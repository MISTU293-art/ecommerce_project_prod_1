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
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "products",
    },
    productName: {
      type: String,
      required: true,
    },
    productImage: {
      type: String,
    },
    unitPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "processing", "shipped", "delivered", "cancelled", "fulfilled"],
      default: "pending",
    },
  },
  {
    timestamps: true,
  },
);

const OrderModel = mongoose.model("orders", OrderSchema);
export { OrderModel };
