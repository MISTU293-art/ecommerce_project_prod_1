import mongoose from "mongoose";

const TransactionSchema = new mongoose.Schema(
  {
    reference: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "orders",
      required: true,
      index: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "customers",
      required: true,
      index: true,
    },
    type: {
      type: String,
      enum: ["sale", "refund"],
      required: true,
      index: true,
    },
    direction: {
      type: String,
      enum: ["credit", "debit"],
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ["pending", "completed", "cancelled", "rejected"],
      default: "pending",
      index: true,
    },
    method: {
      type: String,
      enum: ["cash_on_delivery"],
      default: "cash_on_delivery",
    },
  },
  { timestamps: true },
);

const TransactionModel = mongoose.model("transactions", TransactionSchema);
export { TransactionModel };
