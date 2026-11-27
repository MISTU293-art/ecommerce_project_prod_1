import { AdminModel } from "../models/admin.model.js";
import { ProductModel } from "../models/product.model.js";
import { CustomerModel } from "../models/customer.model.js";
import { OrderModel } from "../models/order.model.js";
import { BannerModel } from "../models/banner.model.js";
import mongoose from "mongoose";

const ORDERS_PER_PAGE = 10;
const ORDER_STATUS_TRANSITIONS = {
    pending: ["accepted", "cancelled"],
    accepted: ["processing", "cancelled"],
    processing: ["shipped", "cancelled"],
    shipped: ["delivered"],
    delivered: [],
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
    return {
        ...order,
        displayItems,
        displayTotal: Number.isFinite(order.totalAmount)
            ? order.totalAmount
            : displayItems.reduce((sum, item) => sum + (item.unitPrice || 0) * (item.quantity || 0), 0),
        nextStatuses: ORDER_STATUS_TRANSITIONS[order.status] || [],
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
            rawRecentOrders,
        ] = await Promise.all([
            CustomerModel.countDocuments(),
            ProductModel.countDocuments({ status: "active" }),
            OrderModel.countDocuments(),
            OrderModel.countDocuments({ status: "pending" }),
            BannerModel.countDocuments({ isActive: true }),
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
        const requestedPage = Number.parseInt(req.query.page, 10);
        const safeRequestedPage =
            Number.isSafeInteger(requestedPage) && requestedPage > 0
                ? requestedPage
                : 1;
        const totalOrders = await OrderModel.countDocuments();
        const totalPages = Math.ceil(totalOrders / ORDERS_PER_PAGE);
        const currentPage = Math.min(safeRequestedPage, Math.max(totalPages, 1));
        const orders = await OrderModel.find()
            .populate("customer", "name email")
            .sort({ createdAt: -1 })
            .skip((currentPage - 1) * ORDERS_PER_PAGE)
            .limit(ORDERS_PER_PAGE)
            .lean();

        return res.render("admin/orders", {
            User: req.user,
            orders: orders.map(prepareOrder),
            totalOrders,
            currentPage,
            totalPages,
            pages: getPageNumbers(currentPage, totalPages),
            pageSize: ORDERS_PER_PAGE,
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
            { $set: { status: nextStatus } },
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
        }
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

export { allAdmins, allOrders, getDashboard, updateOrderStatus };