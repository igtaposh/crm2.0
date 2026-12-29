import PDFDocument from "pdfkit";

export const generate_invoice_pdf = async (data) => {
  const organization = data.organization || {};
  const branch = data.branch || {};
  const company_name = branch.branch_name || organization.name || "Travel Agency";
  const client = data.client || {};
  const quary = data.quary || {};
  const invoice = data.invoice || {};
  const fulfilled_by = data.fulfield_by || data.fulfilled_by || {};

  const currency = String(
    invoice.currency || quary.currency || "INR",
  ).toUpperCase();

  const page_width = 595.28;
  const page_height = 841.89;
  const margin = 35;
  const content_width = page_width - margin * 2;

  const primary = "#17365D";
  const muted = "#64748B";
  const border = "#CBD5E1";
  const light = "#F1F5F9";

  const format_amount = (value) => {
    return Number(value || 0).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const format_date = (value) => {
    if (!value) return "-";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "-";

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  };

  const format_currency = (value) => {
    return `${currency} ${format_amount(value)}`;
  };

  const amount_in_words = (amount) => {
    const number = Math.round(Number(amount || 0) * 100) / 100;

    if (number === 0) return "Zero";

    const ones = [
      "",
      "One",
      "Two",
      "Three",
      "Four",
      "Five",
      "Six",
      "Seven",
      "Eight",
      "Nine",
      "Ten",
      "Eleven",
      "Twelve",
      "Thirteen",
      "Fourteen",
      "Fifteen",
      "Sixteen",
      "Seventeen",
      "Eighteen",
      "Nineteen",
    ];

    const tens = [
      "",
      "",
      "Twenty",
      "Thirty",
      "Forty",
      "Fifty",
      "Sixty",
      "Seventy",
      "Eighty",
      "Ninety",
    ];

    const convert = (value) => {
      if (value < 20) return ones[value];

      if (value < 100) {
        return (
          tens[Math.floor(value / 10)] +
          (value % 10 ? " " + ones[value % 10] : "")
        );
      }

      if (value < 1000) {
        return (
          ones[Math.floor(value / 100)] +
          " Hundred" +
          (value % 100 ? " " + convert(value % 100) : "")
        );
      }

      if (value < 100000) {
        return (
          convert(Math.floor(value / 1000)) +
          " Thousand" +
          (value % 1000 ? " " + convert(value % 1000) : "")
        );
      }

      if (value < 10000000) {
        return (
          convert(Math.floor(value / 100000)) +
          " Lakh" +
          (value % 100000 ? " " + convert(value % 100000) : "")
        );
      }

      return (
        convert(Math.floor(value / 10000000)) +
        " Crore" +
        (value % 10000000 ? " " + convert(value % 10000000) : "")
      );
    };

    const whole = Math.floor(number);
    const paise = Math.round((number - whole) * 100);

    return (
      convert(whole) +
      " Rupees" +
      (paise ? " and " + convert(paise) + " Paise" : "") +
      " Only"
    );
  };

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margins: {
        top: margin,
        bottom: margin,
        left: margin,
        right: margin,
      },
      bufferPages: true,
      info: {
        Title: `Payment Receipt - ${invoice.payment_no || ""}`,
        Author: company_name,
      },
    });

    const chunks = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const draw_line = (x1, y1, x2, y2) => {
      doc
        .strokeColor(border)
        .lineWidth(0.7)
        .moveTo(x1, y1)
        .lineTo(x2, y2)
        .stroke();
    };

    const draw_box = (x, y, width, height, fill = "#FFFFFF") => {
      doc.rect(x, y, width, height).fillAndStroke(fill, border);
    };

    const draw_text = (value, x, y, width, options = {}) => {
      doc
        .font(options.bold ? "Helvetica-Bold" : "Helvetica")
        .fontSize(options.size || 9)
        .fillColor(options.color || "#1E293B")
        .text(String(value ?? "-"), x, y, {
          width,
          align: options.align || "left",
          lineGap: 2,
        });
    };

    const draw_label_value = (label, value, x, y, width) => {
      draw_text(label, x, y, width, {
        bold: true,
        size: 8,
        color: muted,
      });

      draw_text(value || "-", x, y + 13, width, {
        size: 9,
      });
    };

    const company_address = [
      branch.address || organization.address,
      branch.city || organization.city,
      branch.state || organization.state,
      branch.country || organization.country,
      branch.pincode || organization.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    const company_phone = branch.phone || organization.phone;
    const company_email = branch.email || organization.email;
    const company_gstin = branch.gstin || organization.gstin;

    // HEADER

    let y = margin;

    doc.rect(margin, y, content_width, 5).fill(primary);
    y += 17;

    draw_text(company_name, margin, y, 330, {
      bold: true,
      size: 19,
      color: primary,
    });

    draw_text("PAYMENT RECEIPT", 390, y + 2, 170, {
      bold: true,
      size: 15,
      color: primary,
      align: "right",
    });

    y += 30;

    draw_text(company_address, margin, y, 340, { size: 8 });
    y += 13;

    draw_text(
      [
        company_phone ? `Phone: ${company_phone}` : null,
        company_email ? `Email: ${company_email}` : null,
      ]
        .filter(Boolean)
        .join(" | "),
      margin,
      y,
      content_width,
      { size: 8, color: muted },
    );

    y += 13;

    draw_text(
      [organization.website, company_gstin ? `GSTIN: ${company_gstin}` : null]
        .filter(Boolean)
        .join(" | "),
      margin,
      y,
      content_width,
      { size: 8, color: muted },
    );

    y += 18;
    draw_line(margin, y, page_width - margin, y);
    y += 12;

    // RECEIPT INFORMATION

    draw_box(margin, y, content_width, 60, light);

    const half = content_width / 4;

    draw_label_value(
      "Receipt Number",
      invoice.payment_no,
      margin + 10,
      y + 10,
      half - 15,
    );

    draw_label_value(
      "Receipt Date",
      format_date(invoice.created_at),
      margin + half,
      y + 10,
      half - 10,
    );

    draw_label_value(
      "Enquiry Reference",
      quary.quary_no,
      margin + half * 2,
      y + 10,
      half - 10,
    );

    draw_label_value(
      "Payment Method",
      invoice.payment_method,
      margin + half * 3,
      y + 10,
      half - 10,
    );

    y += 75;

    // BILL TO

    draw_text("BILL TO", margin, y, content_width, {
      bold: true,
      size: 10,
      color: primary,
    });

    y += 17;

    const bill_height = 90;

    draw_box(margin, y, content_width, bill_height);

    draw_text(client.name || "-", margin + 12, y + 12, 250, {
      bold: true,
      size: 11,
    });

    if (client.company_name) {
      draw_text(client.company_name, margin + 12, y + 29, 250);
    }

    const client_address = [
      client.address,
      client.city,
      client.state,
      client.country,
      client.pincode,
    ]
      .filter(Boolean)
      .join(", ");

    draw_text(client_address, margin + 12, y + 46, 320, {
      size: 8,
      color: muted,
    });

    draw_text(
      [
        client.phone ? `Phone: ${client.phone}` : null,
        client.email ? `Email: ${client.email}` : null,
      ]
        .filter(Boolean)
        .join(" | "),
      margin + 12,
      y + 63,
      350,
      { size: 8 },
    );

    if (client.gstin) {
      draw_text(`GSTIN: ${client.gstin}`, 400, y + 12, 145, {
        size: 8,
      });
    }

    y += bill_height + 20;

    // PACKAGE DETAILS

    draw_text("PARTICULARS", margin, y, content_width, {
      bold: true,
      size: 10,
      color: primary,
    });

    y += 17;

    const table_x = margin;
    const table_width = content_width;
    const row_height = 27;

    const columns = [
      { title: "Description", width: 300, align: "left" },
      { title: "Amount", width: table_width - 300, align: "right" },
    ];

    draw_box(table_x, y, table_width, row_height, primary);

    let column_x = table_x;

    for (const column of columns) {
      draw_text(column.title, column_x + 9, y + 9, column.width - 18, {
        bold: true,
        size: 9,
        color: "#FFFFFF",
        align: column.align,
      });

      column_x += column.width;
    }

    y += row_height;

    const package_rows = [
      ["Travel Package", quary.itinerary_name || "Travel Package"],
      ["Package Total", format_currency(quary.final_amount)],
    ];

    for (const [label, value] of package_rows) {
      draw_box(table_x, y, table_width, 30);

      draw_text(label, table_x + 9, y + 10, 280);
      draw_text(value, table_x + 309, y + 10, table_width - 318, {
        align: "right",
        bold: label === "Package Total",
      });

      y += 30;
    }

    y += 22;

    // PAYMENT SUMMARY

    draw_text("PAYMENT SUMMARY", margin, y, content_width, {
      bold: true,
      size: 10,
      color: primary,
    });

    y += 17;

    const payment_rows = [
      [
        "Previous Amount Received",
        data.payment_summary?.previous_total_received,
      ],
      ["Current Payment Received", invoice.amount],
      ["Total Amount Received", data.payment_summary?.total_received],
      ["Outstanding Balance", invoice.due_amount],
    ].filter(([, value]) => value != null);

    for (const [label, value] of payment_rows) {
      const is_total = label === "Total Amount Received";
      const is_due = label === "Outstanding Balance";

      draw_box(margin, y, content_width, 29, is_total ? light : "#FFFFFF");

      draw_text(label, margin + 10, y + 9, 330, {
        bold: is_total || is_due,
        color: is_due ? primary : "#334155",
      });

      draw_text(
        format_currency(value),
        margin + 340,
        y + 9,
        content_width - 350,
        {
          bold: true,
          align: "right",
          color: is_due ? primary : "#1E293B",
        },
      );

      y += 29;
    }

    y += 15;

    // AMOUNT IN WORDS

    const amount_words = amount_in_words(invoice.amount);

    draw_box(margin, y, content_width, 48, light);

    draw_text("Amount Received in Words", margin + 10, y + 8, 300, {
      bold: true,
      size: 8,
      color: primary,
    });

    draw_text(amount_words, margin + 10, y + 24, content_width - 20, {
      size: 9,
    });

    y += 65;

    // PAYMENT ACKNOWLEDGEMENT

    draw_text("Thank you for your payment.", margin, y, content_width, {
      bold: true,
      size: 12,
      color: primary,
      align: "center",
    });

    y += 20;

    draw_text(
      "This is a computer-generated payment receipt.",
      margin,
      y,
      content_width,
      { size: 8, color: muted, align: "center" },
    );

    y += 45;

    // SIGNATURE

    const signature_width = 170;

    draw_line(
      page_width - margin - signature_width,
      y + 20,
      page_width - margin,
      y + 20,
    );

    draw_text(
      "Authorized Signatory",
      page_width - margin - signature_width,
      y + 25,
      signature_width,
      { bold: true, size: 8, align: "center" },
    );

    draw_text(
      fulfilled_by.name || "Accounts Department",
      page_width - margin - signature_width,
      y + 39,
      signature_width,
      { size: 8, align: "center", color: muted },
    );

    // FOOTER ON EVERY PAGE

    const pages = doc.bufferedPageRange();

    for (let index = pages.start; index < pages.start + pages.count; index++) {
      doc.switchToPage(index);

      const footer_y = page_height - 37;

      draw_line(margin, footer_y, page_width - margin, footer_y);

      draw_text(
        company_name,
        margin,
        footer_y + 9,
        250,
        { size: 7, color: muted },
      );

      draw_text(
        `Page ${index + 1} of ${pages.count}`,
        page_width - margin - 100,
        footer_y + 9,
        100,
        { size: 7, color: muted, align: "right" },
      );
    }

    doc.end();
  });
};
