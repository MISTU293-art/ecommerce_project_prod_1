import mongoose from "mongoose";

const OrderSchema = new mongoose.Schema(
  {
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "customers",
      required: true,
      index: true,
    },
    items: [
      {
        _id: false,
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "products",
          required: true,
        },
        productName: {
          type: String,
        },
        productImage: {
          type: String,
        },
        unitPrice: {
          type: Number,
          min: 0,
        },
        quantity: {
          type: Number,
          min: 1,
        },
      },
    ],
    totalAmount: {
      type: Number,
      min: 0,
      default: 0,
    },
    shippingAddress: {
      fullName: { type: String, trim: true },
      phone: { type: String, trim: true },
      line1: { type: String, trim: true },
      line2: { type: String, trim: true },
      city: { type: String, trim: true },
      state: { type: String, trim: true },
      postalCode: { type: String, trim: true },
      country: { type: String, trim: true, default: "India" },
    },
    paymentMethod: {
      type: String,
      enum: ["cash_on_delivery"],
      default: "cash_on_delivery",
    },
    paymentStatus: {
      type: String,
      enum: ["pending", "paid"],
      default: "pending",
    },
    refundStatus: {
      type: String,
      enum: ["none", "requested", "refunded", "rejected"],
      default: "none",
      index: true,
    },
    statusHistory: [
      {
        _id: false,
        status: {
          type: String,
          enum: ["pending", "confirmed", "accepted", "packed", "processing", "shipped", "out_for_delivery", "delivered", "cancelled", "returned", "fulfilled", "requested", "refunded", "rejected"],
          required: true,
        },
        changedAt: {
          type: Date,
          default: Date.now,
        },
        note: {
          type: String,
          default: "",
        },
      },
    ],
    stockRestored: {
      type: Boolean,
      default: false,
      index: true,
    },
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "products",
    },
    productName: {
      type: String,
    },
    productImage: {
      type: String,
    },
    unitPrice: {
      type: Number,
      min: 0,
    },
    quantity: {
      type: Number,
      min: 1,
    },
    status: {
      type: String,
      enum: ["pending", "confirmed", "accepted", "packed", "processing", "shipped", "out_for_delivery", "delivered", "cancelled", "returned", "fulfilled", "refunded", "rejected"],
      default: "pending",
    },
  },
  {
    timestamps: true,
  },
);

const OrderModel = mongoose.model("orders", OrderSchema);
export { OrderModel };
