import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host:"smtp.gmail.com",
  port: Number(process.env.SMTP_PORT) || 587,
  secure: Number(process.env.SMTP_PORT) === 465,
  auth: {
    user: "mistu14112006@gmail.com",
    pass: "qjsjxvxyefaxfwix",
  },
});

 async function sendOtpMail(email, otp) {
  await transporter.sendMail({
    from: process.env.MAIL_FROM || process.env.SMTP_USER,
    to: email,
    subject: "Your MyZone login OTP",
    text: `Your OTP is ${otp}. It is valid for 5 minutes.`,
    html: `<p>Your OTP is <b style="font-size:20px">${otp}</b>. It is valid for 5 minutes.</p>`,
  });
}

export {sendOtpMail}