import { uploadImage } from "../utils/imagekit.js";
import { BannerModel } from "../models/banner.model.js";

function validTargetUrl(value) {
  if (!value) {
    return "";
  }
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) {
    return value;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

async function renderBannerManager(req, res, options = {}) {
  try {
    const banners = await BannerModel.find()
      .sort({ order: 1, createdAt: -1 })
      .lean();
    return res.render("admin/banners", {
      User: req.user,
      banners,
      error: options.error || "",
      success: options.success || "",
      form: options.form || {},
    });
  } catch (error) {
    console.error("Banner List Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to load banners",
      message: "We couldn't load the banner manager. Please try again.",
    });
  }
}

async function listBanners(req, res) {
  return renderBannerManager(req, res, {
    success: req.query.created === "1" ? "Banner added successfully." : "",
  });
}

async function addBanner(req, res) {
  const title = req.body.title?.trim();
  const targetUrl = validTargetUrl(req.body.targetUrl?.trim() || "");
  const order = req.body.order === "" || req.body.order === undefined
    ? 0
    : Number(req.body.order);
  const form = {
    title: title || "",
    altText: req.body.altText?.trim() || "",
    targetUrl: req.body.targetUrl?.trim() || "",
    order: Number.isSafeInteger(order) && order >= 0 ? order : 0,
    isActive: req.body.isActive === "on",
  };

  if (!title) {
    return renderBannerManager(req, res, { error: "Enter a banner title.", form });
  }
  if (!req.file) {
    return renderBannerManager(req, res, { error: "Choose an image to upload.", form });
  }
  if (targetUrl === null) {
    return renderBannerManager(req, res, {
      error: "Use a site-relative path or a secure HTTPS link for the banner destination.",
      form,
    });
  }
  if (!Number.isSafeInteger(order) || order < 0) {
    return renderBannerManager(req, res, {
      error: "Display order must be a non-negative whole number.",
      form,
    });
  }

  try {
    const safeFileName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-");
    const uploaded = await uploadImage(
      req.file.buffer,
      `${Date.now()}-${safeFileName}`,
      "/banners",
    );

    await BannerModel.create({
      title,
      imageUrl: uploaded.url,
      imageFileId: uploaded.fileId,
      altText: form.altText || title,
      targetUrl,
      order,
      isActive: form.isActive,
      createdBy: req.user?._id,
    });

    return res.redirect("/admin/management/banners?created=1");
  } catch (error) {
    console.error("Banner Upload Error:", error.message);
    return renderBannerManager(req, res, {
      error: error.message === "IMAGEKIT_PRIVATE_KEY is not configured."
        ? "ImageKit is not configured. Set IMAGEKIT_PRIVATE_KEY in .env and restart the server."
        : "ImageKit could not upload the banner. Check the ImageKit configuration and try again.",
      form,
    });
  }
}

async function handleBannerUploadError(error, req, res, next) {
  if (!error) {
    return next();
  }

  if (error.code === "LIMIT_FILE_SIZE" || error.code === "LIMIT_UNEXPECTED_FILE") {
    return renderBannerManager(req, res, {
      error: error.code === "LIMIT_FILE_SIZE"
        ? "Banner images must be 3 MB or smaller."
        : "Upload one banner image at a time.",
    });
  }

  console.error("Banner Upload Middleware Error:", error.message);
  return renderBannerManager(req, res, {
    error: "The banner image could not be read. Choose a valid image and try again.",
  });
}

async function toggleBanner(req, res) {
  try {
    const banner = await BannerModel.findById(req.params.id);
    if (!banner) {
      return res.status(404).render("admin/error", {
        statusCode: 404,
        title: "Banner not found",
        message: "This banner may have already been removed.",
      });
    }

    banner.isActive = !banner.isActive;
    await banner.save();
    return res.redirect("/admin/management/banners");
  } catch (error) {
    console.error("Banner Status Update Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to update banner",
      message: "We couldn't update this banner. Please try again.",
    });
  }
}

export { addBanner, handleBannerUploadError, listBanners, toggleBanner };
