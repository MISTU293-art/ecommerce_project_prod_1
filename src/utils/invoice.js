import PDFDocument from "pdfkit";

function buildInvoicePdf({ order, customer }) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const document = new PDFDocument({ size: "A4", margin: 48, info: {
      Title: `Invoice ${order._id}`,
      Author: "myZone",
    } });

    document.on("data", (chunk) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    const items = order.items?.length
      ? order.items
      : [{
          productName: order.productName || "Product",
          quantity: order.quantity || 1,
          unitPrice: order.unitPrice || 0,
        }];
    const total = Number(order.totalAmount) ||
      items.reduce((sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 0), 0);
    const address = order.shippingAddress || {};

    document.font("Helvetica-Bold").fontSize(24).fillColor("#2874f0").text("myZone", 48, 48);
    document.font("Helvetica").fontSize(11).fillColor("#333333").text("TAX INVOICE", 48, 76);
    document.font("Helvetica-Bold").text(`Invoice #: ${order._id}`, 350, 48, { align: "right" });
    document.font("Helvetica").text(`Date: ${new Date(order.createdAt).toLocaleDateString()}`, 350, 66, { align: "right" });
    document.moveTo(48, 105).lineTo(547, 105).strokeColor("#2874f0").stroke();

    document.font("Helvetica-Bold").text("Billed to", 48, 125);
    document.font("Helvetica")
      .text(address.fullName || customer?.name || "", 48, 142)
      .text(address.line1 || "", 48, 158)
      .text(`${address.line2 ? `${address.line2}, ` : ""}${address.city || ""}, ${address.state || ""} ${address.postalCode || ""}`, 48, 174)
      .text(`${address.country || ""}`, 48, 190)
      .text(address.phone ? `Phone: ${address.phone}` : "", 48, 206);

    const tableTop = 248;
    document.rect(48, tableTop, 499, 24).fill("#eef3f8");
    document.fillColor("#222").font("Helvetica-Bold").fontSize(10);
    document.text("Item", 58, tableTop + 7);
    document.text("Qty", 345, tableTop + 7);
    document.text("Unit price", 390, tableTop + 7);
    document.text("Amount", 480, tableTop + 7);

    let rowY = tableTop + 32;
    document.font("Helvetica").fontSize(10);
    for (const item of items) {
      const amount = Number(item.unitPrice || 0) * Number(item.quantity || 0);
      document.text(String(item.productName || "Product"), 58, rowY, { width: 275, ellipsis: true });
      document.text(String(item.quantity || 0), 345, rowY);
      document.text(`₹${Number(item.unitPrice || 0).toFixed(2)}`, 390, rowY);
      document.text(`₹${amount.toFixed(2)}`, 480, rowY);
      rowY += 26;
    }

    document.moveTo(48, rowY + 4).lineTo(547, rowY + 4).strokeColor("#dddddd").stroke();
    document.font("Helvetica-Bold").fontSize(13).fillColor("#222").text(`Total: ₹${total.toFixed(2)}`, 360, rowY + 20, { align: "right", width: 187 });
    document.font("Helvetica").fontSize(10).text(`Payment method: Cash on Delivery`, 48, rowY + 58);
    document.text(`Payment status: ${order.paymentStatus || "pending"}`, 48, rowY + 74);
    document.text(`Order status: ${order.status}`, 48, rowY + 90);
    document.fillColor("#6c757d").text("This is a system-generated invoice.", 48, 790, { align: "center", width: 499 });

    document.end();
  });
}

export { buildInvoicePdf };
