import mongoose from "mongoose";

const otpSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    otp: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: { expires: 0 },   // MongoDB auto-deletes the document when this time passes
    },
  },
  { timestamps: true }
);

const otpModel = mongoose.model("otp",otpSchema);
export default otpModel;