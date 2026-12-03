import mongoose from "mongoose";
import { OrderModel } from "../models/order.model.js";
import { ProductModel } from "../models/product.model.js";
import { CustomerModel } from "../models/customer.model.js";
import { publishOrderEvent } from "../utils/order_events.js";
import { TransactionModel } from "../models/transaction.model.js";
import { RefundModel } from "../models/refund.model.js";
import { buildInvoicePdf } from "../utils/invoice.js";

const checkoutFields = [
  "fullName",
  "phone",
  "line1",
  "line2",
  "city",
  "state",
  "postalCode",
  "country",
];

function list(value) {
  if (Array.isArray(value)) return value;
  return value === undefined ? [] : [value];
}

function normalizeRequestedItems(productIds, quantities) {
  const ids = list(productIds);
  const counts = list(quantities);
  if (!ids.length || ids.length !== counts.length) return null;

  const combined = new Map();
  for (let index = 0; index < ids.length; index += 1) {
    const productId = String(ids[index]);
    const quantity = Number(counts[index]);
    if (
      !mongoose.isValidObjectId(productId) ||
      !Number.isSafeInteger(quantity) ||
      quantity < 1
    ) {
      return null;
    }
    const combinedQuantity = (combined.get(productId) || 0) + quantity;
    if (!Number.isSafeInteger(combinedQuantity)) return null;
    combined.set(productId, combinedQuantity);
  }

  return Array.from(combined, ([productId, quantity]) => ({ productId, quantity }));
}

async function loadCheckoutItems(requestedItems) {
  const products = await ProductModel.find({
    _id: { $in: requestedItems.map((item) => item.productId) },
    status: "active",
  })
    .select("_id name main_image price stock")
    .lean();
  const productById = new Map(products.map((product) => [String(product._id), product]));

  return requestedItems
    .filter((item) => productById.has(item.productId))
    .map((item) => ({
      product: productById.get(item.productId),
      productId: item.productId,
      quantity: item.quantity,
      lineTotal: Number(productById.get(item.productId).price) * item.quantity,
    }));
}

function renderCheckout(res, { items, source, error = "", address = {}, status = 200 }) {
  const totalAmount = items.reduce((sum, item) => sum + item.lineTotal, 0);
  return res.status(status).render("customer/checkout", {
    items,
    source,
    error,
    address,
    totalAmount,
    canPlaceOrder: items.length > 0 && items.every((item) => item.quantity <= item.product.stock),
  });
}

function validateAddress(body) {
  const address = Object.fromEntries(
    checkoutFields.map((field) => [field, String(body[field] || "").trim()]),
  );
  const requiredFields = ["fullName", "phone", "line1", "city", "state", "postalCode", "country"];
  if (requiredFields.some((field) => !address[field])) {
    return { address, error: "Complete all required delivery address fields." };
  }
  const maxLengths = {
    fullName: 100,
    line1: 200,
    line2: 200,
    city: 80,
    state: 80,
    postalCode: 12,
    country: 80,
  };
  if (Object.entries(maxLengths).some(([field, maxLength]) => address[field].length > maxLength)) {
    return { address, error: "Some delivery address fields are too long." };
  }
  if (!/^[0-9+()\-\s]{8,20}$/.test(address.phone)) {
    return { address, error: "Enter a valid contact phone number." };
  }
  if (!/^[a-zA-Z0-9 -]{4,12}$/.test(address.postalCode)) {
    return { address, error: "Enter a valid postal or ZIP code." };
  }
  return { address, error: "" };
}

async function showCheckout(req, res) {
  try {
    let requestedItems;
    let source;
    if (req.query.source === "cart") {
      source = "cart";
      const customer = await CustomerModel.findById(req.customer._id).select("cart").lean();
      requestedItems = (customer?.cart || []).map((item) => ({
        productId: String(item.product),
        quantity: Number(item.quantity),
      }));
      if (!requestedItems.length) return res.redirect("/cart");
    } else {
      source = "product";
      const productId = String(req.query.productId || "");
      const quantity = Number(req.query.quantity || 1);
      if (!mongoose.isValidObjectId(productId) || !Number.isSafeInteger(quantity) || quantity < 1) {
        return res.status(400).render("admin/error", {
          statusCode: 400,
          title: "Invalid checkout",
          message: "Choose a valid product and quantity before checking out.",
        });
      }
      requestedItems = [{ productId, quantity }];
    }

    const items = await loadCheckoutItems(requestedItems);
    if (items.length !== requestedItems.length) {
      return renderCheckout(res, {
        items,
        source,
        error: "One or more products are no longer available. Review your cart before placing the order.",
        status: 409,
      });
    }
    const unavailable = items.some((item) => item.quantity > item.product.stock);
    return renderCheckout(res, {
      items,
      source,
      error: unavailable ? "The requested quantity is not currently in stock." : "",
      status: unavailable ? 409 : 200,
    });
  } catch (error) {
    console.error("Checkout Load Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to load checkout",
      message: "We couldn't prepare your checkout. Please try again.",
    });
  }
}

async function placeCheckoutOrder(req, res) {
  let requestedItems = normalizeRequestedItems(req.body.productIds, req.body.quantities);
  const source = req.body.source === "cart" ? "cart" : "product";
  let items = [];

  try {
    if (!requestedItems) {
      return renderCheckout(res, {
        items,
        source,
        address: req.body,
        error: "The checkout items are invalid. Return to your cart and try again.",
        status: 400,
      });
    }

    items = await loadCheckoutItems(requestedItems);
    if (items.length !== requestedItems.length) {
      return renderCheckout(res, {
        items,
        source,
        address: req.body,
        error: "One or more products are no longer available. Review your cart before placing the order.",
        status: 409,
      });
    }

    const { address, error: addressError } = validateAddress(req.body);
    if (addressError) {
      return renderCheckout(res, {
        items,
        source,
        address,
        error: addressError,
        status: 400,
      });
    }
    if (req.body.paymentMethod !== "cash_on_delivery") {
      return renderCheckout(res, {
        items,
        source,
        address,
        error: "Cash on Delivery is the only available payment method.",
        status: 400,
      });
    }

    if (items.some((item) => item.quantity > item.product.stock)) {
      return renderCheckout(res, {
        items,
        source,
        address,
        error: "The requested quantity is no longer available. Please update your cart.",
        status: 409,
      });
    }

    const reservations = [];
    let order;
    try {
      for (const item of items) {
        const product = await ProductModel.findOneAndUpdate(
          {
            _id: item.productId,
            status: "active",
            stock: { $gte: item.quantity },
          },
          { $inc: { stock: -item.quantity } },
          { new: true },
        ).select("_id name main_image price");

        if (!product) {
          throw new Error("CHECKOUT_STOCK_UNAVAILABLE");
        }
        reservations.push({ product, quantity: item.quantity });
      }

      const orderItems = reservations.map(({ product, quantity }) => ({
        product: product._id,
        productName: product.name,
        productImage: product.main_image,
        unitPrice: Number(product.price),
        quantity,
      }));
      const totalAmount = orderItems.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0,
      );

      [order] = await OrderModel.create([{
        customer: req.customer._id,
        items: orderItems,
        product: orderItems[0].product,
        productName: orderItems[0].productName,
        productImage: orderItems[0].productImage,
        unitPrice: orderItems[0].unitPrice,
        quantity: orderItems[0].quantity,
        totalAmount,
        shippingAddress: address,
        paymentMethod: "cash_on_delivery",
        paymentStatus: "pending",
        status: "pending",
        statusHistory: [{ status: "pending", changedAt: new Date(), note: "Order placed" }],
      }]);
    } catch (error) {
      for (const reservation of reservations) {
        try {
          await ProductModel.updateOne(
            { _id: reservation.product._id },
            { $inc: { stock: reservation.quantity } },
          );
        } catch (rollbackError) {
          console.error("Checkout Stock Rollback Error:", rollbackError);
        }
      }

      if (error.message === "CHECKOUT_STOCK_UNAVAILABLE") {
        return renderCheckout(res, {
          items,
          source,
          address,
          error: "Stock changed while you were checking out. Please review the available quantities.",
          status: 409,
        });
      }
      throw error;
    }

    try {
      await TransactionModel.create({
        reference: `SALE-${order._id}`,
        order: order._id,
        customer: req.customer._id,
        type: "sale",
        direction: "credit",
        amount: order.totalAmount,
        status: "pending",
        method: "cash_on_delivery",
      });
    } catch (transactionError) {
      console.error("Sale Ledger Entry Error:", transactionError);
    }

    let cartCleanupFailed = false;
    if (source === "cart") {
      try {
        await CustomerModel.updateOne(
          { _id: req.customer._id },
          { $pull: { cart: { product: { $in: requestedItems.map((item) => item.productId) } } } },
        );
      } catch (error) {
        cartCleanupFailed = true;
        console.error("Ordered Cart Cleanup Error:", error);
      }
    }

    publishOrderEvent({
      type: "order.created",
      audience: "all",
      customerId: String(req.customer._id),
      orderId: String(order._id),
      status: order.status,
    });

    return res.render("customer/order-confirmation", {
      order,
      cartCleanupFailed,
    });
  } catch (error) {
    console.error("Place Order Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to place order",
      message: "We couldn't place your order. Please try again.",
    });
  }
}

async function redirectOrderToCheckout(req, res) {
  const quantity = Number(req.body.quantity || 1);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return res.redirect(`/product/view/${req.params._id}?orderError=unavailable`);
  }
  return res.redirect(
    303,
    `/checkout?productId=${encodeURIComponent(req.params._id)}&quantity=${quantity}`,
  );
}

async function cancelCustomerOrder(req, res) {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    return res.redirect("/account?cancel=not-allowed");
  }
  try {
    const order = await OrderModel.findOneAndUpdate(
      {
        _id: req.params.orderId,
        customer: req.customer._id,
        status: { $in: ["pending", "confirmed", "accepted", "packed", "processing"] },
      },
      {
        $set: { status: "cancelled" },
        $push: { statusHistory: { status: "cancelled", changedAt: new Date(), note: "Cancelled by customer" } },
      },
      { new: true },
    );
    if (!order) return res.redirect("/account?cancel=not-allowed");
    publishOrderEvent({
      type: "order.updated",
      audience: "all",
      customerId: String(req.customer._id),
      orderId: String(order._id),
      status: "cancelled",
    });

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
    return res.redirect("/account?cancelled=1");
  } catch (error) {
    console.error("Customer Order Cancellation Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to cancel order",
      message: "We couldn't cancel the order. Please try again.",
    });
  }
}

async function downloadCustomerInvoice(req, res) {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    return res.status(404).render("admin/error", {
      statusCode: 404,
      title: "Invoice not found",
      message: "This invoice is invalid or unavailable.",
    });
  }
  try {
    const order = await OrderModel.findOne({
      _id: req.params.orderId,
      customer: req.customer._id,
    }).populate("customer", "name email").lean();
    if (!order) {
      return res.status(404).render("admin/error", {
        statusCode: 404,
        title: "Invoice not found",
        message: "This invoice does not belong to your account.",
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
    console.error("Customer Invoice Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to download invoice",
      message: "We couldn't prepare this invoice.",
    });
  }
}

async function requestCustomerRefund(req, res) {
  if (!mongoose.isValidObjectId(req.params.orderId)) {
    return res.redirect("/account?refund=invalid");
  }
  try {
    const order = await OrderModel.findOne({
      _id: req.params.orderId,
      customer: req.customer._id,
      status: { $in: ["delivered", "fulfilled"] },
      paymentStatus: "paid",
    });
    if (!order) return res.redirect("/account?refund=invalid");

    const existing = await RefundModel.findOne({ order: order._id });
    if (existing) return res.redirect("/account?refund=exists");

    await RefundModel.create({
      order: order._id,
      customer: req.customer._id,
      amount: order.totalAmount || order.unitPrice * order.quantity,
      reason: String(req.body.reason || "").trim(),
    });
    await OrderModel.updateOne(
      { _id: order._id },
      {
        $set: { refundStatus: "requested" },
        $push: { statusHistory: { status: "requested", changedAt: new Date(), note: "Refund requested by customer" } },
      },
    );
    await TransactionModel.create({
      reference: `REFUND-${order._id}-REQUEST`,
      order: order._id,
      customer: req.customer._id,
      type: "refund",
      direction: "debit",
      amount: order.totalAmount || order.unitPrice * order.quantity,
      status: "pending",
      method: "cash_on_delivery",
    });
    publishOrderEvent({
      type: "refund.requested",
      audience: "all",
      customerId: String(req.customer._id),
      orderId: String(order._id),
      status: "requested",
    });
    return res.redirect("/account?refund=requested");
  } catch (error) {
    console.error("Customer Refund Request Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to request refund",
      message: "We couldn't submit the refund request. Please try again.",
    });
  }
}

export {
  cancelCustomerOrder,
  downloadCustomerInvoice,
  placeCheckoutOrder,
  redirectOrderToCheckout,
  requestCustomerRefund,
  showCheckout,
};
