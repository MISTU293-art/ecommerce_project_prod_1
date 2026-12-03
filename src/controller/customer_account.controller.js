import { OrderModel } from "../models/order.model.js";

const ORDERS_PER_PAGE = 10;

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

async function showCustomerAccount(req, res) {
  try {
    res.set("Cache-Control", "no-store");
    const requestedPage = Number.parseInt(req.query.page, 10);
    const safeRequestedPage =
      Number.isSafeInteger(requestedPage) && requestedPage > 0
        ? requestedPage
        : 1;
    const filter = { customer: req.customer._id };
    const totalOrders = await OrderModel.countDocuments(filter);
    const totalPages = Math.ceil(totalOrders / ORDERS_PER_PAGE);
    const currentPage = Math.min(safeRequestedPage, Math.max(totalPages, 1));
    const orders = await OrderModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((currentPage - 1) * ORDERS_PER_PAGE)
      .limit(ORDERS_PER_PAGE)
      .lean()
      .then((results) => results.map((order) => {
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
          statusTimeline: order.status === "cancelled"
            ? [{ label: "Cancelled", active: true, completed: true }]
            : ["pending", "confirmed", "packed", "shipped", "out_for_delivery", "delivered"].map((status, index, steps) => ({
                label: status === "pending" ? "Order placed"
                  : status === "confirmed" ? "Confirmed"
                    : status === "packed" ? "Packed"
                      : status === "shipped" ? "Shipped"
                        : status === "out_for_delivery" ? "Out for delivery"
                          : "Delivered",
                active: status === (order.status === "accepted" ? "confirmed" : order.status === "processing" ? "packed" : order.status),
                completed: steps.indexOf(order.status === "accepted" ? "confirmed" : order.status === "processing" ? "packed" : order.status) >= index,
                changedAt: order.statusHistory?.find((entry) => entry.status === status)?.changedAt,
              })),
          displayTotal: Number.isFinite(order.totalAmount) && order.totalAmount > 0
            ? order.totalAmount
            : displayItems.reduce(
              (sum, item) => sum + (item.unitPrice || 0) * (item.quantity || 0),
              0,
            ),
        };
      }));

    return res.render("customer/account", {
      customer: req.customer,
      orders,
      cancellationMessage: req.query.cancelled
        ? "Your pending order was cancelled."
        : req.query.cancel === "not-allowed"
          ? "Only your own pending orders can be cancelled."
          : "",
      refundMessage: req.query.refund === "requested"
        ? "Your refund request was submitted."
        : req.query.refund === "exists"
          ? "A refund request already exists for this order."
          : req.query.refund === "invalid"
            ? "This order is not eligible for a refund."
            : "",
      totalOrders,
      currentPage,
      totalPages,
      pages: getPageNumbers(currentPage, totalPages),
      pageSize: ORDERS_PER_PAGE,
    });
  } catch (error) {
    console.error("Customer Account Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to load account",
      message: "We couldn't load your account details. Please try again.",
    });
  }
}

export { showCustomerAccount };
