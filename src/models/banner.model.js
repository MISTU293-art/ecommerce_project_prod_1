import mongoose from "mongoose";

const BannerSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    imageUrl: {
      type: String,
      required: true,
    },
    imageFileId: {
      type: String,
    },
    altText: {
      type: String,
      trim: true,
      maxlength: 160,
    },
    targetUrl: {
      type: String,
      trim: true,
      default: "",
    },
    order: {
      type: Number,
      min: 0,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "admins",
    },
  },
  {
    timestamps: true,
  },
);

BannerSchema.index({ isActive: 1, order: 1 });

const BannerModel = mongoose.model("banners", BannerSchema);
export { BannerModel };
