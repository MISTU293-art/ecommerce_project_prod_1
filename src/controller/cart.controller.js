import mongoose from "mongoose";
import { CustomerModel } from "../models/customer.model.js";
import { ProductModel } from "../models/product.model.js";

const CART_ERRORS = {
  invalidQuantity: "Enter a valid quantity.",
  unavailable: "This product is no longer available.",
  stock: "The requested quantity exceeds the available stock.",
};

async function showCart(req, res) {
  try {
    const customer = await CustomerModel.findById(req.customer._id)
      .select("cart")
      .lean();
    const cart = customer?.cart || [];
    const productIds = cart.map((item) => item.product);
    const products = await ProductModel.find({ _id: { $in: productIds } })
      .select("name price main_image stock status")
      .lean();
    const productsById = new Map(
      products.map((product) => [product._id.toString(), product]),
    );
    const items = cart.map((item) => {
      const productId = item.product.toString();
      const product = productsById.get(productId) || null;
      const available = product?.status === "active" && product.stock >= item.quantity;
      return {
        productId,
        product,
        quantity: item.quantity,
        available,
        lineTotal: available ? product.price * item.quantity : 0,
      };
    });

    return res.render("customer/cart", {
      items,
      subtotal: items.reduce((total, item) => total + item.lineTotal, 0),
      error: CART_ERRORS[req.query.error] || "",
      success: req.query.added === "1" ? "Product added to your cart." : "",
    });
  } catch (error) {
    console.error("Cart Load Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to load cart",
      message: "We couldn't load your cart. Please try again.",
    });
  }
}

async function addToCart(req, res) {
  const quantity = Number(req.body.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return res.redirect("/cart?error=invalidQuantity");
  }
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.redirect("/cart?error=unavailable");
  }

  try {
    const [product, customer] = await Promise.all([
      ProductModel.findOne({
        _id: req.params.productId,
        status: "active",
      }).select("stock"),
      CustomerModel.findById(req.customer._id),
    ]);

    if (!product || !customer) {
      return res.redirect("/cart?error=unavailable");
    }

    const existingItem = customer.cart.find(
      (item) => item.product.toString() === product._id.toString(),
    );
    const nextQuantity = (existingItem?.quantity || 0) + quantity;
    if (nextQuantity > product.stock) {
      return res.redirect("/cart?error=stock");
    }

    if (existingItem) {
      existingItem.quantity = nextQuantity;
    } else {
      customer.cart.push({ product: product._id, quantity });
    }
    await customer.save();
    return res.redirect("/cart?added=1");
  } catch (error) {
    console.error("Add To Cart Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to update cart",
      message: "We couldn't add this product to your cart. Please try again.",
    });
  }
}

async function updateCartItem(req, res) {
  const quantity = Number(req.body.quantity);
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return res.redirect("/cart?error=invalidQuantity");
  }
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.redirect("/cart?error=unavailable");
  }

  try {
    const [product, customer] = await Promise.all([
      ProductModel.findOne({
        _id: req.params.productId,
        status: "active",
      }).select("stock"),
      CustomerModel.findById(req.customer._id),
    ]);
    if (!product || !customer) {
      return res.redirect("/cart?error=unavailable");
    }
    if (quantity > product.stock) {
      return res.redirect("/cart?error=stock");
    }

    const item = customer.cart.find(
      (entry) => entry.product.toString() === product._id.toString(),
    );
    if (!item) {
      return res.redirect("/cart?error=unavailable");
    }

    item.quantity = quantity;
    await customer.save();
    return res.redirect("/cart");
  } catch (error) {
    console.error("Cart Update Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to update cart",
      message: "We couldn't update your cart. Please try again.",
    });
  }
}

async function removeFromCart(req, res) {
  if (!mongoose.isValidObjectId(req.params.productId)) {
    return res.redirect("/cart?error=unavailable");
  }

  try {
    const customer = await CustomerModel.findById(req.customer._id);
    if (!customer) {
      return res.redirect("/login?redirect=%2Fcart");
    }
    customer.cart = customer.cart.filter(
      (item) => item.product.toString() !== req.params.productId.toLowerCase(),
    );
    await customer.save();
    return res.redirect("/cart");
  } catch (error) {
    console.error("Remove From Cart Error:", error);
    return res.status(500).render("admin/error", {
      statusCode: 500,
      title: "Unable to update cart",
      message: "We couldn't remove this product. Please try again.",
    });
  }
}

export { addToCart, removeFromCart, showCart, updateCartItem };
