import PDFDocument from "pdfkit";

export const generate_itinerary_pdf = async (data) => {
  const organization = data.organization || {};
  const branch = data.branch || {};
  const company_name = branch.branch_name || organization.name || "Travel Agency";
  const client = data.client || {};
  const quary = data.quary || {};
  const itinerary = data.itinerary || {};
  const itinerary_days = data.itinerary_days || [];
  const destinations = data.destinations || [];
  const hotels = data.hotels || [];
  const transport = data.transport || null;
  const policies = data.policies ?? (data.policy ? [data.policy] : []);
  const terms = data.terms ?? (data.term ? [data.term] : []);
  const currency = String(quary.currency || "INR").toUpperCase();

  const format_date = (value) => {
    if (!value) {
      return "To be confirmed";
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return "To be confirmed";
    }

    return date.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "Asia/Kolkata",
    });
  };

  const format_amount = (value) => {
    if (value == null || value === "") {
      return "Not finalized";
    }

    return `${currency} ${Number(value).toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  };

  const list_item_text = (item) => {
    if (typeof item === "string") {
      return item;
    }

    return item?.title || item?.description || "";
  };

  let trip_duration = "";
  if (quary.date_from && quary.date_to) {
    const start = new Date(`${quary.date_from}T00:00:00Z`);
    const end = new Date(`${quary.date_to}T00:00:00Z`);
    const nights = Math.round((end - start) / 86400000);
    if (Number.isFinite(nights) && nights >= 0) {
      trip_duration = `${nights + 1} days / ${nights} nights`;
    }
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 42,
      bufferPages: true,
      info: {
        Title: `Travel Itinerary - ${quary.quary_no || ""}`,
        Author: company_name,
      },
    });
    const chunks = [];
    const primary = "#123B4B";
    const secondary = "#168477";
    const muted = "#64748B";
    const content_width = doc.page.width - 84;

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const section = (title, space = 70) => {
      if (doc.y > doc.page.height - doc.page.margins.bottom - space) {
        doc.addPage();
      }

      doc.moveDown(0.7);
      doc.font("Helvetica-Bold").fontSize(14).fillColor(primary).text(title);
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

      if (doc.y > doc.page.height - doc.page.margins.bottom - 38) {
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

    const paragraph = (value) => {
      if (!value) {
        return;
      }

      doc
        .font("Helvetica")
        .fontSize(10)
        .fillColor("#334155")
        .text(String(value), {
          width: content_width,
          lineGap: 3,
        });
      doc.moveDown(0.5);
    };

    const list = (title, items) => {
      if (!Array.isArray(items) || !items.length) {
        return;
      }

      section(title);
      for (const item of items) {
        const text = list_item_text(item);
        if (text) {
          paragraph(`- ${text}`);
        }
      }
    };

    doc.rect(0, 0, doc.page.width, 9).fill(primary);
    doc.y = 28;
    doc
      .font("Helvetica-Bold")
      .fontSize(13)
      .fillColor(secondary)
      .text(company_name);
    doc.moveDown(0.5);
    doc
      .font("Helvetica-Bold")
      .fontSize(25)
      .fillColor(primary)
      .text("TRAVEL ITINERARY");
    doc
      .font("Helvetica")
      .fontSize(13)
      .fillColor(muted)
      .text(itinerary.name || "Customized Travel Package");
    field("Enquiry reference", quary.quary_no);

    section("Prepared for");
    field("Client", client.name);
    field("Email", client.email);
    field("Phone", client.phone);

    section("Travel summary");
    field("Arrival", format_date(quary.date_from));
    field("Departure", format_date(quary.date_to));
    field("Duration", trip_duration);
    field("Adults", quary.adults);
    field("Children", quary.childs);
    field("Pickup", quary.pickup_location);
    field("Drop-off", quary.drop_location);

    section("Destinations");
    for (const destination of destinations) {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 70) {
        doc.addPage();
      }

      doc
        .font("Helvetica-Bold")
        .fontSize(12)
        .fillColor(secondary)
        .text(`${destination.visit_order}. ${destination.title}`, {
          width: content_width,
        });
      const location = [destination.state, destination.country]
        .filter(Boolean)
        .join(", ");
      if (location) {
        paragraph(location);
      }
      paragraph(destination.description);
      doc.moveDown(0.2);
    }

    section("Day-wise travel schedule", 205);
    for (const day of itinerary_days) {
      if (doc.y > doc.page.height - doc.page.margins.bottom - 145) {
        doc.addPage();
      }

      doc
        .font("Helvetica-Bold")
        .fontSize(12)
        .fillColor(secondary)
        .text(`DAY ${day.day_number}: ${day.title || "Travel schedule"}`);
      field("Starting point", day.starting_point);
      field("Ending point", day.ending_point);
      field(
        "Travel distance",
        day.distance_km == null ? null : `${day.distance_km} km`,
      );
      field("Estimated duration", day.travel_duration);
      paragraph(day.description);
      doc.moveDown(0.3);
    }

    section("Accommodation");
    if (!hotels.length) {
      paragraph("Accommodation details are to be confirmed.");
    }
    for (const hotel of hotels) {
      field(`Hotel ${hotel.checkin_order}`, hotel.name);
      field("Destination", hotel.destination_name);
      field(
        "Category",
        Number(hotel.stars) > 0 ? `${hotel.stars}-star property` : null,
      );
      paragraph(hotel.description);
    }
    paragraph(
      "Accommodation remains provisional until confirmed by the supplier.",
    );

    section("Transportation", 135);
    if (transport) {
      field("Vehicle", transport.vehicle_name);
      field("Vehicle type", transport.vehicle_type);
      field(
        "Destinations",
        transport.destination_names || [transport.destination_from, transport.destination_to]
          .filter(Boolean)
          .join(" to "),
      );
      paragraph(transport.description);
    } else {
      paragraph("Transportation details are to be confirmed.");
    }
    paragraph(
      "Transportation remains provisional until confirmed by the supplier.",
    );

    list("Package inclusions", itinerary.inclusions);
    list("Package exclusions", itinerary.exclusions);

    for (const policy of policies) {
      section(policy.title || "Travel policy");
      paragraph(policy.description);
    }
    for (const term of terms) {
      section(term.title || "Terms and conditions");
      paragraph(term.description);
    }

    section("Package pricing");
    field("Subtotal", format_amount(quary.sub_total));
    field("Discount", format_amount(quary.discount));
    field("Tax amount", format_amount(quary.tax_amount));
    field("Final package amount", format_amount(quary.final_amount));
    if (data.payment) {
      field("Current payment", format_amount(data.payment.amount));
      field(
        "Total amount received",
        format_amount(data.payment_summary?.total_received),
      );
      field(
        "Outstanding balance",
        format_amount(data.payment_summary?.outstanding_balance),
      );
    }

    section("Organization contact");
    field("Organization", organization.name);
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
          `${company_name} | Page ${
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
