import PDFDocument from "pdfkit";

export const generate_invoice_pdf = async (data) => {
  const organization = data.organization || {};
  const branch = data.branch || {};
  const client = data.client || {};
  const quary = data.quary || {};
  const invoice = data.invoice || {};
  const fulfilled_by = data.fulfield_by || data.fulfilled_by || {};
  const currency = String(
    invoice.currency || quary.currency || "INR",
  ).toUpperCase();

  const format_amount = (value) => {
    const amount = Number(value || 0);
    return `${currency} ${amount.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const format_date = (value) => {
    if (!value) {
      return "Not available";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "Not available";
    }

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  };

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 42,
      bufferPages: true,
      info: {
        Title: `Payment Receipt - ${invoice.payment_no || quary.quary_no || ""}`,
        Author: organization.name || "Travel Agency",
      },
    });
    const chunks = [];
    const primary = "#123B4B";
    const muted = "#64748B";
    const green = "#16714C";
    const content_width = doc.page.width - 84;

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const section = (title) => {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 65) {
        doc.addPage();
      }

      doc.moveDown(0.7);
      doc.font("Helvetica-Bold").fontSize(13).fillColor(primary).text(title);
      doc.moveDown(0.3);
      doc
        .strokeColor("#DCE5E8")
        .moveTo(42, doc.y)
        .lineTo(42 + content_width, doc.y)
        .stroke();
      doc.moveDown(0.4);
    };

    const field = (label, value) => {
      if (value == null || value === "") {
        return;
      }

      if (doc.y > doc.page.height - doc.page.margins.bottom - 35) {
        doc.addPage();
      }

      doc
        .font("Helvetica-Bold")
        .fontSize(9)
        .fillColor(primary)
        .text(`${label}: `, { continued: true });
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#334155")
        .text(String(value), { lineGap: 2 });
      doc.moveDown(0.25);
    };

    doc.rect(0, 0, doc.page.width, 8).fill(primary);
    doc.y = 28;
    doc
      .font("Helvetica-Bold")
      .fontSize(19)
      .fillColor(primary)
      .text(organization.name || "Travel Agency");
    field("Branch", branch.branch_name);
    field(
      "Address",
      [branch.address, branch.city, branch.state, branch.country]
        .filter(Boolean)
        .join(", "),
    );
    field("Phone", branch.phone || organization.phone);
    field("Email", branch.email || organization.email);
    field("Website", organization.website);

    if (branch.gstin || organization.gstin) {
      field("GSTIN", branch.gstin || organization.gstin);
    }

    section("PAYMENT RECEIPT");
    field("Payment reference", invoice.payment_no);
    field("Payment date", format_date(invoice.created_at));
    field("Enquiry reference", quary.quary_no);
    field("Travel package", quary.itinerary_name);
    field("Payment method", invoice.payment_method);
    field("Recorded by", fulfilled_by.name || "Accounts team");

    section("BILL TO");
    field("Client", client.name);
    field("Company", client.company_name);
    field(
      "Billing address",
      [client.address, client.city, client.state, client.country]
        .filter(Boolean)
        .join(", "),
    );
    field("Email", client.email);
    field("Phone", client.phone);
    if (client.gstin) {
      field("GSTIN", client.gstin);
    }

    section("PAYMENT DETAILS");
    const rows = [
      ["Package total", quary.final_amount],
      [
        "Previous amount received",
        data.payment_summary?.previous_total_received,
      ],
      ["Payment received", invoice.amount],
      ["Total received at this payment", data.payment_summary?.total_received],
      ["Outstanding balance", invoice.due_amount],
    ].filter(([, value]) => value != null);

    for (const [label, value] of rows) {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 32) {
        doc.addPage();
      }

      const y = doc.y;
      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor(muted)
        .text(label, 48, y, { width: 280 });
      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor(primary)
        .text(format_amount(value), 328, y, {
          width: content_width - 286,
          align: "right",
        });
      doc.y = y + 22;
    }

    if (doc.y > doc.page.height - doc.page.margins.bottom - 88) {
      doc.addPage();
    }

    const highlight_y = doc.y + 8;
    doc.roundedRect(42, highlight_y, content_width, 62, 8).fill("#E6F4EE");
    doc
      .font("Helvetica-Bold")
      .fontSize(10)
      .fillColor(green)
      .text("PAYMENT RECEIVED", 56, highlight_y + 12);
    doc
      .font("Helvetica-Bold")
      .fontSize(20)
      .fillColor(green)
      .text(format_amount(invoice.amount), 56, highlight_y + 29);
    doc.x = 42;
    doc.y = highlight_y + 78;

    doc
      .font("Helvetica-Bold")
      .fontSize(12)
      .fillColor(primary)
      .text("Thank you for your payment.", { align: "center" });
    doc.moveDown(0.4);
    doc
      .font("Helvetica")
      .fontSize(9)
      .fillColor(muted)
      .text("This is a computer-generated payment receipt.", {
        align: "center",
      });

    const pages = doc.bufferedPageRange();
    const footer_contact = [
      branch.phone || organization.phone,
      branch.email || organization.email,
      organization.website,
    ]
      .filter(Boolean)
      .join(" | ");

    for (
      let index = pages.start;
      index < pages.start + pages.count;
      index += 1
    ) {
      doc.switchToPage(index);
      const bottom_margin = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(muted)
        .text(footer_contact, 42, doc.page.height - 43, {
          width: content_width,
          align: "center",
          lineBreak: false,
        })
        .fontSize(8)
        .text(
          `${organization.name || "Travel Agency"} | Page ${
            index - pages.start + 1
          } of ${pages.count}`,
          42,
          doc.page.height - 27,
          {
            width: content_width,
            align: "center",
            lineBreak: false,
          },
        );
      doc.page.margins.bottom = bottom_margin;
    }

    doc.end();
  });
};
