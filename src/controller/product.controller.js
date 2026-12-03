import { ProductModel } from "../models/product.model.js";
import { uploadImage } from "../utils/imagekit.js";

const ADMIN_PRODUCTS_PER_PAGE = 10;

async function addProduct(req, res) {
  try {
    const {
      name,
      brand,
      sku,
      category,
      short_description,
      description,
      tags,
      mrp,
      price,
      stock,
      unit,
      seller_name,
      gst_no,
      weight,
      warranty_months,
      refund_exists,
      refund_days,
      refund_policy,
      status,
      is_featured,
    } = req.body;

    // ---------- Validation ----------
    if (!name || !price || !category) {
      return res.render("admin/product-add", {
        error: "Name, price, and category are required",
        success: "",
      });
    }

    if (!req.file) {
      return res.render("admin/product-add", {
        error: "Main image is required",
        success: "",
      });
    }

    const numericPrice = Number(price);
    const numericMrp = mrp ? Number(mrp) : undefined;

    if (numericMrp && numericPrice > numericMrp) {
      return res.render("admin/product-add", {
        error: "Selling price cannot be more than MRP",
        success: "",
      });
    }

    // ---------- ImageKit Upload ----------
    const safeFileName = req.file.originalname.replace(/[^a-zA-Z0-9._-]/g, "-");
    const uploaded = await uploadImage(
      req.file.buffer,
      `${Date.now()}-${safeFileName}`,
      "/products",
    );

    // ---------- Save Product ----------
    await ProductModel.create({
      name: name.trim(),
      brand: brand ? brand.trim() : undefined,
      sku: sku && sku.trim() !== "" ? sku.trim() : undefined,
      category,
      short_description: short_description ? short_description.trim() : undefined,
      description: description ? description.trim() : undefined,
      tags: tags
        ? tags
            .split(",")
            .map((t) => t.trim().toLowerCase())
            .filter(Boolean)
        : [],
      mrp: numericMrp,
      price: numericPrice,
      stock: stock ? Number(stock) : 0,
      unit: unit || "piece",
      main_image: uploaded.url,
      main_image_id: uploaded.fileId,
      seller: {
        name: seller_name ? seller_name.trim() : undefined,
        gst_no: gst_no ? gst_no.trim().toUpperCase() : undefined,
      },
      weight: weight ? Number(weight) : undefined,
      warranty_months: warranty_months ? Number(warranty_months) : 0,
      refund: {
        exists: refund_exists === "yes",
        days: refund_exists === "yes" && refund_days ? Number(refund_days) : 7,
        policy: refund_policy ? refund_policy.trim() : undefined,
      },
      status: status || "active",
      is_featured: is_featured === "on" || is_featured === "true" || is_featured === true,
      created_by: req.user?._id,
    });

    return res.render("admin/product-add", {
      error: "",
      success: "Product added successfully",
    });
  } catch (err) {
    console.error("Add Product Error:", err);

    // Duplicate SKU or unique index violation
    if (err.code === 11000) {
      return res.render("admin/product-add", {
        error: "A product with this SKU or unique property already exists",
        success: "",
      });
    }

    // Mongoose validation error
    if (err.name === "ValidationError") {
      return res.render("admin/product-add", {
        error: Object.values(err.errors)[0].message,
        success: "",
      });
    }

    return res.render("admin/product-add", {
      error: "Internal Server Error",
      success: "",
    });
  }
}

async function allproducts(req, res) {
    try {
        const requestedPage = Number.parseInt(req.query.page, 10);
        const safeRequestedPage =
            Number.isSafeInteger(requestedPage) && requestedPage > 0
                ? requestedPage
                : 1;
        const totalAllProducts = await ProductModel.countDocuments();
        const totalProducts = await ProductModel.countDocuments({ status: "active" });
        const totalPages = Math.ceil(totalAllProducts / ADMIN_PRODUCTS_PER_PAGE);
        const currentPage = Math.min(safeRequestedPage, Math.max(totalPages, 1));
        const products = await ProductModel.find()
            .select("-short_description -description")
            .sort({ createdAt: -1, _id: -1 })
            .skip((currentPage - 1) * ADMIN_PRODUCTS_PER_PAGE)
            .limit(ADMIN_PRODUCTS_PER_PAGE)
            .lean();
        let pages;
        if (totalPages <= 7) {
            pages = Array.from({ length: totalPages }, (_, index) => index + 1);
        } else if (currentPage <= 4) {
            pages = [1, 2, 3, 4, 5, null, totalPages];
        } else if (currentPage >= totalPages - 3) {
            pages = [1, null, totalPages - 4, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
        } else {
            pages = [1, null, currentPage - 1, currentPage, currentPage + 1, null, totalPages];
        }

        return res.render('admin/products', {
            products,
            totalProducts,
            totalAllProducts,
            currentPage,
            totalPages,
            pages,
            pageSize: ADMIN_PRODUCTS_PER_PAGE,
        })
    }
    catch (err) {
        console.error("Product List Error:", err);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load products",
            message: "We couldn't load the product list. Please try again.",
        });
    }
}

async function productProfile(req,res) {
    try{
        const product = await ProductModel.findById(req.params._id).limit(1)
        if(!product){
            return res.redirect('/product/products')
        }

        return res.render('admin/product_profile',{
            product
        })
    }
    catch(err){
        console.error("Product Profile Error:", err);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load product",
            message: "We couldn't load this product. Please try again.",
        });
    }
}

async function publicProductDetails(req, res) {
    try {
        const product = await ProductModel.findOne({
            _id: req.params._id,
            status: "active",
        });

        if (!product) {
            return res.status(404).render("admin/error", {
                statusCode: 404,
                title: "Product not found",
                message: "This product is unavailable or may have been removed.",
            });
        }

        return res.render("product/details", {
            product,
            orderError: req.query.orderError === "unavailable",
        });
    } catch (err) {
        if (err.name === "CastError") {
            return res.status(404).render("admin/error", {
                statusCode: 404,
                title: "Product not found",
                message: "This product is unavailable or may have been removed.",
            });
        }
        console.error("Public Product Details Error:", err);
        return res.status(500).render("admin/error", {
            statusCode: 500,
            title: "Unable to load product",
            message: "We couldn't load this product. Please try again.",
        });
    }
}

export { addProduct, allproducts, productProfile, publicProductDetails };
