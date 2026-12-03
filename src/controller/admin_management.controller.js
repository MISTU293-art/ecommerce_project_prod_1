import { AdminModel } from "../models/admin.model.js";
import { ProductModel } from "../models/product.model.js";
import { CustomerModel } from "../models/customer.model.js";
import { OrderModel } from "../models/order.model.js";
import { BannerModel } from "../models/banner.model.js";
import mongoose from "mongoose";
import { publishOrderEvent } from "../utils/order_events.js";
import { RefundModel } from "../models/refund.model.js";
import { TransactionModel } from "../models/transaction.model.js";
import { buildInvoicePdf } from "../utils/invoice.js";

const ORDERS_PER_PAGE = 10;
const ORDER_STATUS_TRANSITIONS = {
    pending: ["confirmed", "accepted", "cancelled"],
    confirmed: ["packed", "cancelled"],
    accepted: ["packed", "processing", "cancelled"],
    packed: ["shipped", "cancelled"],
    processing: ["packed", "shipped", "cancelled"],
    shipped: ["out_for_delivery", "delivered"],
    out_for_delivery: ["delivered"],
    delivered: ["returned", "fulfilled"],
    returned: [],
    fulfilled: [],
    refunded: [],
    rejected: [],
    cancelled: [],
    fulfilled: [],
};

function prepareOrder(order) {
    const displayItems = order.items?.length
        ? order.items
        : [{
            product: order.product,
            productName: order.productName,
            productImage: order.productImage,
            unitPrice: order.unitPrice,
            quantity: order.quantity,
        }];
    const deliverySteps = ["pending", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"];
    const normalizedStatus = order.status === "accepted" ? "confirmed"
        : order.status === "processing" ? "packed"
            : order.status;
    const currentIndex = deliverySteps.indexOf(normalizedStatus);
    const statusTimeline = order.status === "cancelled"
        ? [{
            key: "cancelled",
            label: "Cancelled",
            active: true,
            completed: true,
            changedAt: order.statusHistory?.find((entry) => entry.status === "cancelled")?.changedAt,
        }]
        : deliverySteps.map((status, index) => ({
            key: status,
            label: status === "pending" ? "Order placed"
                : status === "confirmed" ? "Confirmed"
                    : status === "packed" ? "Packed"
                        : status === "shipped" ? "Shipped"
                            : status === "out_for_delivery" ? "Out for delivery"
                                : "Delivered",
            active: status === normalizedStatus,
            completed: currentIndex >= index,
            changedAt: order.statusHistory?.find((entry) => entry.status === status)?.changedAt,
        }));
    return {
        ...order,
        displayItems,
        displayTotal: Number.isFinite(order.totalAmount) && order.totalAmount > 0
            ? order.totalAmount
            : displayItems.reduce((sum, item) => sum + (item.unitPrice || 0) * (item.quantity || 0), 0),
        nextStatuses: ORDER_STATUS_TRANSITIONS[order.status] || [],
        statusTimeline,
    };
}

function getPageNumbers(currentPage, totalPages) {
    if (totalPages <= 7) {
        return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    if (currentPage <= 4) {
        return [1, 2, 3, 4, 5, null, totalPages];
    }
    if (currentPage >= totalPages - 3) {
        return [1, null, totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
    }
    return [1, null, currentPage - 1, currentPage, currentPage + 1, null, totalPages];
}

async function getDashboard(req, res) {
    try {
        const [
            customerCount,
            activeProductCount,
            orderCount,
            pendingOrderCount,
            activeBannerCount,
            pendingRefundCount,
            transactionCount,
            paidOrderCount,
            paidAmount,
            pendingCodCount,
            pendingCodAmount,
            refundedAmount,
            rawRecentOrders,
        ] = await Promise.all([
            CustomerModel.countDocuments(),
            ProductModel.countDocuments({ status: "active" }),
            OrderModel.countDocuments(),
            OrderModel.countDocuments({ status: "pending" }),
            BannerModel.countDocuments({ isActive: true }),
            RefundModel.countDocuments({ status: "pending" }),
            TransactionModel.countDocuments(),
            OrderModel.countDocuments({ paymentStatus: "paid" }),
            OrderModel.aggregate([
                { $match: { paymentStatus: "paid" } },
                { $group: { _id: null, amount: { $sum: "$totalAmount" } } },
            ]),
            OrderModel.countDocuments({ paymentStatus: "pending", status: { $ne: "cancelled" } }),
            OrderModel.aggregate([
                { $match: { paymentStatus: "pending", status: { $ne: "cancelled" } } },
                { $group: { _id: null, amount: { $sum: "$totalAmount" } } },
            ]),
            TransactionModel.aggregate([
                { $match: { type: "refund", status: "completed" } },
                { $group: { _id: null, amount: { $sum: "$amount" } } },
            ]),
            OrderModel.find()
                .populate("customer", "name email")
                .sort({ createdAt: -1 })
                .limit(5)
                .lean(),
        ]);

        const recentOrders = typeof prepareOrder === "function"
            ? rawRecentOrders.map(prepareOrder)
            : rawRecentOrders;

        return res.render("admin/dashboard", {
            User: req.user,
            admin: req.user,
            metrics: {
                customerCount,
                activeProductCount,
                orderCount,
                pendingOrderCount,
                activeBannerCount,
                pendingRefundCount,
                transactionCount,
            },
            recentOrders,
        });
    } catch (error) {
        console.error("Dashboard Load Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load dashboard",
            message: "We couldn't load the marketplace dashboard. Please try again.",
        });
    }
}

async function allAdmins(req, res) {
    try {

        const admins = await AdminModel.find()
            .select("-password -accessToken -refreshToken")
            .sort({ createdAt: -1 })
            .lean();

        return res.render("admin/admin", {
            User: req.user,
            admins,
            error: ""
        });

    } catch (err) {

        console.error("Admin Fetch Error:", err);

        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load administrators",
            message: "Something went wrong while fetching administrators.",
        });

    }
}

async function allOrders(req, res) {
    try {
        res.set("Cache-Control", "no-store");
        const validStatuses = [
            "pending",
            "confirmed",
            "accepted",
            "packed",
            "processing",
            "shipped",
            "out_for_delivery",
            "delivered",
            "cancelled",
            "returned",
            "fulfilled",
        ];
        const statusFilter = validStatuses.includes(req.query.status)
            ? req.query.status
            : "";
        const filter = statusFilter ? { status: statusFilter } : {};
        const requestedPage = Number.parseInt(req.query.page, 10);
        const safeRequestedPage =
            Number.isSafeInteger(requestedPage) && requestedPage > 0
                ? requestedPage
                : 1;
        const totalOrders = await OrderModel.countDocuments(filter);
        const totalPages = Math.ceil(totalOrders / ORDERS_PER_PAGE);
        const currentPage = Math.min(safeRequestedPage, Math.max(totalPages, 1));
        const orders = await OrderModel.find(filter)
            .populate("customer", "name email")
            .sort({ createdAt: -1 })
            .skip((currentPage - 1) * ORDERS_PER_PAGE)
            .limit(ORDERS_PER_PAGE)
            .lean();
        const [
            paidOrderCount,
            paidAmount,
            pendingCodCount,
            pendingCodAmount,
        ] = await Promise.all([
            OrderModel.countDocuments({ paymentStatus: "paid" }),
            OrderModel.aggregate([
                { $match: { paymentStatus: "paid" } },
                { $group: { _id: null, amount: { $sum: "$totalAmount" } } },
            ]),
            OrderModel.countDocuments({ paymentStatus: "pending", status: { $ne: "cancelled" } }),
            OrderModel.aggregate([
                { $match: { paymentStatus: "pending", status: { $ne: "cancelled" } } },
                { $group: { _id: null, amount: { $sum: "$totalAmount" } } },
            ]),
        ]);

        return res.render("admin/orders", {
            User: req.user,
            orders: orders.map(prepareOrder),
            totalOrders,
            currentPage,
            totalPages,
            pages: getPageNumbers(currentPage, totalPages),
            pageSize: ORDERS_PER_PAGE,
            statusFilter,
            orderSummary: {
                paidOrderCount,
                paidAmount: paidAmount[0]?.amount || 0,
                pendingCodCount,
                pendingCodAmount: pendingCodAmount[0]?.amount || 0,
            },
            statusMessage: req.query.status === "updated"
                ? "Order status updated."
                : req.query.status === "invalid"
                    ? "That status change is not allowed."
                    : "",
        });
    } catch (error) {
        console.error("Order List Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load orders",
            message: "We couldn't load the order list. Please try again.",
        });
    }
}

async function updateOrderStatus(req, res) {
    const nextStatus = String(req.body.status || "");
    if (!mongoose.isValidObjectId(req.params.orderId)) {
        return res.redirect("/admin/management/orders?status=invalid");
    }
    try {
        const order = await OrderModel.findById(req.params.orderId).lean();
        const allowedStatuses = ORDER_STATUS_TRANSITIONS[order?.status] || [];
        if (!order || !allowedStatuses.includes(nextStatus)) {
            return res.redirect("/admin/management/orders?status=invalid");
        }

        const updatedOrder = await OrderModel.findOneAndUpdate(
            { _id: order._id, status: order.status },
            {
                $set: {
                    status: nextStatus,
                    paymentStatus: ["delivered", "fulfilled"].includes(nextStatus)
                        ? "paid"
                        : order.paymentStatus,
                },
                $push: {
                    statusHistory: {
                        status: nextStatus,
                        changedAt: new Date(),
                        note: "Status updated by admin",
                    },
                },
            },
            { new: true },
        ).lean();
        if (!updatedOrder) {
            return res.redirect("/admin/management/orders?status=invalid");
        }

        if (nextStatus === "cancelled") {
            const items = order.items?.length
                ? order.items
                : [{ product: order.product, quantity: order.quantity }];
            for (const item of items) {
                const result = await ProductModel.updateOne(
                    { _id: item.product },
                    { $inc: { stock: item.quantity } },
                );
                if (result.matchedCount === 0) {
                    console.error("Cancelled Order Stock Restore Error: product not found", item.product);
                }
            }
            await OrderModel.updateOne(
                { _id: order._id, stockRestored: false },
                { $set: { stockRestored: true } },
            );
            await TransactionModel.updateOne(
                { order: order._id, type: "sale" },
                { $set: { status: "cancelled" } },
            );
        }
        if (["delivered", "fulfilled"].includes(nextStatus)) {
            await TransactionModel.updateOne(
                { order: order._id, type: "sale" },
                { $set: { status: "completed" } },
            );
        }
        publishOrderEvent({
            type: "order.updated",
            audience: "all",
            customerId: String(order.customer),
            orderId: String(updatedOrder._id),
            status: updatedOrder.status,
        });
        return res.redirect("/admin/management/orders?status=updated");
    } catch (error) {
        console.error("Order Status Update Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to update order",
            message: "We couldn't update this order. Please try again.",
        });
    }
}

async function downloadAdminInvoice(req, res) {
    if (!mongoose.isValidObjectId(req.params.orderId)) {
        return res.status(404).render("admin/error", {
            statusCode: 404,
            title: "Invoice not found",
            message: "This invoice is invalid or unavailable.",
        });
    }
    try {
        const order = await OrderModel.findOne({ _id: req.params.orderId })
            .populate("customer", "name email")
            .lean();
        if (!order) {
            return res.status(404).render("admin/error", {
                statusCode: 404,
                title: "Invoice not found",
                message: "The requested invoice could not be found.",
            });
        }
        const pdf = await buildInvoicePdf({ order, customer: order.customer });
        res.set({
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="invoice-${order._id}.pdf"`,
            "Cache-Control": "no-store",
            "Content-Length": pdf.length,
        });
        return res.send(pdf);
    } catch (error) {
        console.error("Admin Invoice Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to download invoice",
            message: "We couldn't prepare this invoice.",
        });
    }
}

async function allRefunds(req, res) {
    try {
        const [refunds, eligibleOrders] = await Promise.all([
            RefundModel.find()
                .populate("customer", "name email")
                .populate("order")
                .sort({ createdAt: -1 })
                .lean(),
            OrderModel.find({
                status: { $in: ["delivered", "fulfilled"] },
                paymentStatus: "paid",
                refundStatus: "none",
            })
                .populate("customer", "name email")
                .sort({ createdAt: -1 })
                .lean(),
        ]);
        return res.render("admin/refunds", {
            User: req.user,
            refunds,
            eligibleOrders,
            message: req.query.message === "updated"
                ? "Refund status updated."
                : req.query.message === "created"
                    ? "Refund request created."
                    : req.query.message === "invalid"
                        ? "The refund could not be processed."
                        : "",
        });
    } catch (error) {
        console.error("Refund List Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load refunds",
            message: "We couldn't load refund records.",
        });
    }
}

async function createRefund(req, res) {
    if (!mongoose.isValidObjectId(req.body.orderId)) {
        return res.redirect("/admin/management/refunds?message=invalid");
    }
    try {
        const order = await OrderModel.findOne({
            _id: req.body.orderId,
            status: { $in: ["delivered", "fulfilled"] },
            paymentStatus: "paid",
            refundStatus: "none",
        });
        if (!order) return res.redirect("/admin/management/refunds?message=invalid");

        const refund = await RefundModel.findOneAndUpdate(
            { order: order._id },
            {
                $setOnInsert: {
                    order: order._id,
                    customer: order.customer,
                    amount: order.totalAmount || order.unitPrice * order.quantity,
                    reason: String(req.body.reason || "").trim(),
                    status: "pending",
                },
            },
            { upsert: true, new: true },
        );
        await OrderModel.updateOne(
            { _id: order._id },
            {
                $set: { refundStatus: "requested" },
                $push: { statusHistory: { status: "requested", changedAt: new Date(), note: "Refund created by admin" } },
            },
        );
        await TransactionModel.findOneAndUpdate(
            { reference: `REFUND-${order._id}-REQUEST` },
            {
                $setOnInsert: {
                    reference: `REFUND-${order._id}-REQUEST`,
                    order: order._id,
                    customer: order.customer,
                    type: "refund",
                    direction: "debit",
                    amount: refund.amount,
                    status: "pending",
                    method: "cash_on_delivery",
                },
            },
            { upsert: true, new: true },
        );
        return res.redirect("/admin/management/refunds?message=created");
    } catch (error) {
        console.error("Create Refund Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to create refund",
            message: "We couldn't create this refund request.",
        });
    }
}

async function updateRefundStatus(req, res) {
    const nextStatus = String(req.body.status || "");
    if (
        !mongoose.isValidObjectId(req.params.refundId) ||
        !["approved", "rejected"].includes(nextStatus)
    ) {
        return res.redirect("/admin/management/refunds?message=invalid");
    }
    try {
        const refund = await RefundModel.findOneAndUpdate(
            { _id: req.params.refundId, status: "pending" },
            {
                $set: {
                    status: nextStatus,
                    processedBy: req.user._id,
                    processedAt: new Date(),
                },
            },
            { new: true },
        );
        if (!refund) return res.redirect("/admin/management/refunds?message=invalid");

        await OrderModel.updateOne(
            { _id: refund.order },
            {
                $set: { refundStatus: nextStatus === "approved" ? "refunded" : "rejected" },
                $push: {
                    statusHistory: {
                        status: nextStatus === "approved" ? "refunded" : "rejected",
                        changedAt: new Date(),
                        note: `Refund ${nextStatus} by admin`,
                    },
                },
            },
        );
        await TransactionModel.updateOne(
            { order: refund.order, type: "refund" },
            { $set: { status: nextStatus === "approved" ? "completed" : "rejected" } },
        );
        publishOrderEvent({
            type: "refund.updated",
            audience: "all",
            customerId: String(refund.customer),
            orderId: String(refund.order),
            status: nextStatus,
        });
        return res.redirect("/admin/management/refunds?message=updated");
    } catch (error) {
        console.error("Update Refund Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to update refund",
            message: "We couldn't update this refund.",
        });
    }
}

async function allTransactions(req, res) {
    try {
        const [transactions, totals] = await Promise.all([
            TransactionModel.find()
                .populate("customer", "name email")
                .populate("order")
                .sort({ createdAt: -1 })
                .limit(500)
                .lean(),
            TransactionModel.aggregate([
                {
                    $group: {
                        _id: "$status",
                        amount: { $sum: "$amount" },
                        count: { $sum: 1 },
                    },
                },
            ]),
        ]);
        return res.render("admin/transactions", {
            User: req.user,
            transactions,
            totals,
        });
    } catch (error) {
        console.error("Transaction Ledger Error:", error);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load transactions",
            message: "We couldn't load the transaction ledger.",
        });
    }
}

export {
    allAdmins,
    allOrders,
    allRefunds,
    allTransactions,
    createRefund,
    downloadAdminInvoice,
    getDashboard,
    updateOrderStatus,
    updateRefundStatus,
};