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
          displayTotal: Number.isFinite(order.totalAmount)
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
