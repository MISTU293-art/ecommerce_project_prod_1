import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { AdminModel } from "../models/admin.model.js";
import otpModel from "../models/otp.model.js";
import { sendOtpMail } from "../utils/otp_email.js";
async function RegisterAdmin(req, res) {
  try {
    const { name, email, password } = req.body;
    if (!name?.trim() || !email?.trim() || !password) {
      return res.status(400).json({
        message: "Please Fill All Fields",
      });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const isAdminExists = await AdminModel.findOne({ email: normalizedEmail });
    if (isAdminExists) {
      return res.render("admin/register", {
        success: "",
        error: "Admin Already Exists",
      });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const Admin = await AdminModel.create({
      name: name.trim(),
      email: normalizedEmail,
      password: hashedPassword,
      isActive: "active"
    });
    const accessToken = jwt.sign(
      {
        _id: Admin._id,
        name: Admin.name,
      },
      process.env.ACCESS_TOKEN_SECRET,
      {
        expiresIn: "7d",
      },
    );
    Admin.accessToken = accessToken;
    await Admin.save();
    return res.status(201).json({
      message: "Admin Created",
    });
  } catch (err) {
    console.error("Admin Register Error:", err);
    return res.status(500).json({
      message: "Unable to register administrator.",
    });
  }
}


async function loginAdmin(req, res) {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.render("admin/login", {
        error: "Fill All Details",
        success: ""
      });
    }

    const User = await AdminModel.findOne({
      email: email.trim().toLowerCase()
    });

    if (!User) {
      return res.render("admin/login", {
        error: "Invalid Credentials",
        success: ""
      });
    }

    const isPasswordMatched = await bcrypt.compare(
      password,
      User.password
    );

    if (!isPasswordMatched) {
      return res.render("admin/login", {
        error: "Invalid Credentials",
        success: ""
      });
    }

    if (User.isActive !== "active") {
      return res.render("admin/login", {
        error: "Your account is inactive",
        success: ""
      });
    }

    // Generate six-digit OTP
    const otp = Math.floor(Math.random() * 1000000)
      .toString()
      .padStart(6, "0");

    // OTP validity: 2 minutes
    const OTP_TTL_MS = 2 * 60 * 1000;

    // Hash OTP
    const otpHash = await bcrypt.hash(otp, 10);

    // Remove previous OTPs for this email
    await otpModel.deleteMany({
      email: User.email
    });

    // Store new OTP
    const OtpModel = await otpModel.create({
      email: User.email,
      otp: otpHash,
      expiresAt: new Date(Date.now() + OTP_TTL_MS)
    });

    // Send OTP email
    try {
      await sendOtpMail(User.email, otp);
    } catch (mailError) {
      await otpModel.deleteOne({ _id: OtpModel._id });
      throw mailError;
    }

    // Do not generate authentication cookies yet.
    // Authentication happens only after OTP verification.

    return res.render("admin/otp_page", {
      email: User.email,
      message: "OTP sent successfully",
      time: OtpModel.expiresAt.getTime()
    });

  } catch (err) {
    console.error("Admin Login Error:", err);

    return res.status(500).render("admin/login", {
      error: "Something went wrong. Please try again.",
      success: ""
    });
  }
}

async function logout(req, res) {
  try {
    res.clearCookie("accessToken");
    res.clearCookie("refreshToken");

    return res.redirect("/admin/login");

  } catch (error) {
    console.error("Logout Error:", error);
    return res.status(500).send("Something went wrong.");
  }
}


async function verifyOtp(req, res) {
  try {
    const { email, otp } = req.body;

    if (!email?.trim() || !otp) {
      return res.status(400).render("admin/login", {
        error: "Email and OTP are required",
        success: ""
      });
    }

    if (!/^\d{6}$/.test(otp)) {
      return res.status(400).render("admin/login", {
        error: "Invalid OTP format",
        success: ""
      });
    }

    const User = await AdminModel.findOne({
      email: email.trim().toLowerCase()
    });

    if (!User) {
      return res.status(401).render("admin/login", {
        error: "Invalid verification request",
        success: ""
      });
    }

    // Find OTP associated with this email
    const emailMatch = await otpModel.findOne({
      email: User.email
    });

    if (!emailMatch) {
      return res.status(400).render("admin/login", {
        error: "OTP not found. Please login again.",
        success: ""
      });
    }

    // Check OTP expiration
    if (Date.now() >= new Date(emailMatch.expiresAt).getTime()) {

      await otpModel.deleteOne({
        _id: emailMatch._id
      });

      return res.status(400).render("admin/login", {
        error: "OTP expired. Please login again.",
        success: ""
      });
    }

    // Compare submitted OTP with hashed OTP
    const isOtpValid = await bcrypt.compare(
      otp,
      emailMatch.otp
    );

    if (!isOtpValid) {
      return res.status(400).render("admin/otp_page", {
        email: User.email,
        message: "Invalid OTP. Please try again",
        time: emailMatch.expiresAt.getTime()
      });
    }

    // OTP verified: delete it
    await otpModel.deleteOne({
      _id: emailMatch._id
    });

    // Generate access token
    const accessToken = jwt.sign(
      {
        _id: User._id,
        email: User.email
      },
      process.env.ACCESS_TOKEN_SECRET,
      {
        expiresIn: "7d"
      }
    );

    // Generate refresh token
    const refreshToken = jwt.sign(
      {
        _id: User._id,
        email: User.email
      },
      process.env.REFRESH_TOKEN_SECRET,
      {
        expiresIn: "7d"
      }
    );

    const cookieOptions = {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: "/"
    };

    // Save access token if your Admin schema uses this field
    User.accessToken = accessToken;
    await User.save();

    // Set authentication cookies only after OTP verification
    res.cookie("accessToken", accessToken, cookieOptions);
    res.cookie("refreshToken", refreshToken, cookieOptions);

    return res.redirect("/admin/dashboard");

  } catch (err) {
    console.error("OTP Verification Error:", err);

    return res.status(500).render("admin/login", {
      error: "Something went wrong. Please try again.",
      success: ""
    });
  }
}


export { RegisterAdmin, loginAdmin, logout,verifyOtp };
