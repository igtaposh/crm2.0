import { Resend } from "resend";

export const sent_welcome_email = async (user, organization) => {
  const escape_html = (value) =>
    String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  const user_name = escape_html(user.name);
  const organization_name = escape_html(organization.name);
  const resend = new Resend(process.env.RESEND_API_KEY);
  const year = new Date().getFullYear();
  const text = `Hello ${user.name},

Welcome to ${organization.name}! Your account is ready.

For your login credentials, please contact your organization's administrator or authorized representative. If your credentials are still being prepared, they will let you know as soon as they are available.

Warm regards,
The ${organization.name} Team`;
  const { error } = await resend.emails.send({
    from: process.env.OTP_EMAIL_FROM || "verify@resend.dev",
    to: [user.email],
    subject: `Welcome to ${organization.name}`,
    text,
    html: `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Welcome to ${organization_name}</title>
  <style>
    @keyframes welcome-float {
      0%, 100% { transform: translateY(0); }
      50% { transform: translateY(-5px); }
    }
    @media (prefers-reduced-motion: reduce) {
      .welcome-icon { animation: none !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f2f6f4;font-family:Arial,Helvetica,sans-serif;color:#20332d;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f2f6f4;padding:36px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 12px 36px rgba(20,54,42,0.10);">
          <tr>
            <td align="center" style="padding:38px 28px 32px;background-color:#123d31;background-image:linear-gradient(135deg,#123d31,#23624d);color:#ffffff;">
              <div class="welcome-icon" style="display:inline-block;width:64px;height:64px;line-height:64px;border-radius:50%;background:#ffffff;color:#176044;font-size:30px;font-weight:bold;animation:welcome-float 3s ease-in-out infinite;">&#10003;</div>
              <p style="margin:18px 0 8px;color:#c9e6d8;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;">A new beginning</p>
              <h1 style="margin:0;font-size:30px;line-height:1.25;color:#ffffff;">Welcome aboard!</h1>
              <p style="margin:12px 0 0;color:#e0eee8;font-size:15px;line-height:1.6;">We're glad you're here at ${organization_name}.</p>
            </td>
          </tr>
          <tr>
            <td style="padding:36px 34px 18px;">
              <h2 style="margin:0 0 14px;color:#123d31;font-size:22px;line-height:1.4;">Hello ${user_name},</h2>
              <p style="margin:0;color:#52635d;font-size:15px;line-height:1.8;">
                Your account with <strong style="color:#20332d;">${organization_name}</strong> is ready. We look forward to working with you.
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;background:#f1f7f3;border:1px solid #dcebe1;border-radius:14px;">
                <tr>
                  <td style="padding:20px 22px;">
                    <p style="margin:0 0 8px;color:#176044;font-size:14px;font-weight:bold;">Getting started</p>
                    <p style="margin:0;color:#52635d;font-size:14px;line-height:1.75;">
                      For your login credentials, please contact your organization's administrator or authorized representative. If your credentials are still being prepared, they will let you know as soon as they are available.
                    </p>
                  </td>
                </tr>
              </table>
              <p style="margin:24px 0 0;color:#52635d;font-size:14px;line-height:1.7;">
                Warm regards,<br />
                <strong style="color:#123d31;">The ${organization_name} Team</strong>
              </p>
            </td>
          </tr>
          <tr>
            <td align="center" style="padding:22px 24px;background:#f8faf9;border-top:1px solid #edf1ee;">
              <p style="margin:0 0 6px;color:#7a8983;font-size:12px;">&copy; ${year} ${organization_name}. All rights reserved.</p>
              <p style="margin:0;color:#9aa59f;font-size:11px;line-height:1.6;">This is an automated welcome email. Please do not reply.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
  });

  if (error) {
    throw new Error("Could not send welcome email.");
  }
};
