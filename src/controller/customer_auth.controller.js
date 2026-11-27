import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { CustomerModel } from "../models/customer.model.js";

function safeRedirect(value) {
  if (
    typeof value !== "string" ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return "/";
  }
  return value;
}

function setCustomerSession(res, customer) {
  const token = jwt.sign(
    { _id: customer._id, role: "customer" },
    process.env.ACCESS_TOKEN_SECRET,
    { expiresIn: "7d" },
  );
  res.cookie("customerAccessToken", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: "/",
  });
}

async function showCustomerLogin(req, res) {
  if (req.customer) {
    return res.redirect(
      req.query.redirect ? safeRedirect(req.query.redirect) : "/account",
    );
  }
  return res.render("customer/login", {
    error: "",
    redirect: safeRedirect(req.query.redirect),
  });
}

async function showCustomerRegister(req, res) {
  if (req.customer) {
    return res.redirect(
      req.query.redirect ? safeRedirect(req.query.redirect) : "/account",
    );
  }
  return res.render("customer/register", {
    error: "",
    redirect: safeRedirect(req.query.redirect),
  });
}

async function registerCustomer(req, res) {
  const name = req.body.name?.trim();
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;
  const redirect = safeRedirect(req.body.redirect);

  if (!name || !email || !password) {
    return res.status(400).render("customer/register", {
      error: "Name, email, and password are required.",
      redirect,
    });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).render("customer/register", {
      error: "Enter a valid email address.",
      redirect,
    });
  }
  if (password.length < 8) {
    return res.status(400).render("customer/register", {
      error: "Password must be at least 8 characters.",
      redirect,
    });
  }

  try {
    const existingCustomer = await CustomerModel.findOne({ email });
    if (existingCustomer) {
      return res.status(409).render("customer/register", {
        error: "An account with that email already exists. Please log in.",
        redirect,
      });
    }

    const customer = await CustomerModel.create({
      name,
      email,
      password: await bcrypt.hash(password, 12),
    });
    setCustomerSession(res, customer);
    return res.redirect(redirect);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).render("customer/register", {
        error: "An account with that email already exists. Please log in.",
        redirect,
      });
    }
    console.error("Customer Registration Error:", error);
    return res.status(500).render("customer/register", {
      error: "We couldn't create your account. Please try again.",
      redirect,
    });
  }
}

async function loginCustomer(req, res) {
  const email = req.body.email?.trim().toLowerCase();
  const password = req.body.password;
  const redirect = safeRedirect(req.body.redirect);

  if (!email || !password) {
    return res.status(400).render("customer/login", {
      error: "Email and password are required.",
      redirect,
    });
  }

  try {
    const customer = await CustomerModel.findOne({ email }).select("+password");
    if (!customer || !(await bcrypt.compare(password, customer.password))) {
      return res.status(401).render("customer/login", {
        error: "Invalid email or password.",
        redirect,
      });
    }

    setCustomerSession(res, customer);
    return res.redirect(redirect);
  } catch (error) {
    console.error("Customer Login Error:", error);
    return res.status(500).render("customer/login", {
      error: "We couldn't log you in. Please try again.",
      redirect,
    });
  }
}

function logoutCustomer(req, res) {
  res.clearCookie("customerAccessToken", { path: "/" });
  return res.redirect("/");
}

export {
  loginCustomer,
  logoutCustomer,
  registerCustomer,
  showCustomerLogin,
  showCustomerRegister,
};
