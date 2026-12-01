import type { APIRoute } from 'astro';

// Prerendering turned off for on-demand hybrid Node execution
export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const contentType = request.headers.get('content-type') || '';
    let payload: Record<string, any> = {};
    let fileAttachment: { filename: string; content: string; contentType: string } | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      for (const [key, value] of formData.entries()) {
        if (value instanceof File) {
          if (value.size > 0 && value.size <= 26214400) { // 25MB limit
            try {
              const arrayBuffer = await value.arrayBuffer();
              const buffer = Buffer.from(arrayBuffer);
              fileAttachment = {
                filename: value.name,
                content: buffer.toString('base64'),
                contentType: value.type || 'application/octet-stream',
              };
            } catch (err) {
              console.warn('[Quote API] Could not buffer attached file:', err);
            }
          }
        } else {
          payload[key] = value.toString();
        }
      }
    } else if (contentType.includes('application/json')) {
      payload = await request.json();
    } else {
      const text = await request.text();
      const params = new URLSearchParams(text);
      for (const [key, value] of params.entries()) {
        payload[key] = value;
      }
    }

    // Required fields validation
    const fullName = (payload.full_name || '').trim();
    const email = (payload.email || '').trim();
    const businessName = (payload.business_name || '').trim();
    const serviceType = (payload.service_type || 'digitizing').trim();

    if (!fullName || !email || !businessName) {
      return new Response(
        JSON.stringify({
          success: false,
          error: 'Missing required contact fields: full_name, email, and business_name are required.',
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Generate unique commercial quote ticket reference
    const ticketRef = 'MSW-QUOTE-' + Math.floor(1000 + Math.random() * 9000);
    const resendApiKey = process.env.RESEND_API_KEY || (import.meta as any).env?.RESEND_API_KEY;

    // Send notification email via Resend if RESEND_API_KEY is configured
    if (resendApiKey) {
      try {
        const emailHtml = `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #171C23;">
            <div style="background-color: #0F1318; padding: 24px; border-bottom: 3px solid #C6A66A;">
              <h1 style="color: #F5F2EA; margin: 0; font-size: 20px; text-transform: uppercase; letter-spacing: 1px;">
                Meridian Stitchworks <span style="color: #C6A66A;">Commercial Quote</span>
              </h1>
              <p style="color: #A3A8B0; margin: 6px 0 0; font-size: 13px;">Reference Ticket: <strong>${ticketRef}</strong></p>
            </div>
            
            <div style="padding: 24px; background-color: #FAFAF8; border: 1px solid #E5E2D9;">
              <h2 style="font-size: 16px; margin-top: 0; color: #0F1318; border-bottom: 1px solid #E5E2D9; padding-bottom: 8px;">
                Customer Information
              </h2>
              <table style="width: 100%; font-size: 14px; margin-bottom: 20px;">
                <tr><td style="width: 140px; color: #68707C;"><strong>Name:</strong></td><td>${fullName}</td></tr>
                <tr><td style="color: #68707C;"><strong>Business:</strong></td><td>${businessName}</td></tr>
                <tr><td style="color: #68707C;"><strong>Email:</strong></td><td><a href="mailto:${email}" style="color: #C6A66A;">${email}</a></td></tr>
                <tr><td style="color: #68707C;"><strong>Phone:</strong></td><td>${payload.phone || 'N/A'}</td></tr>
              </table>

              <h2 style="font-size: 16px; margin-top: 0; color: #0F1318; border-bottom: 1px solid #E5E2D9; padding-bottom: 8px;">
                Production Specifications
              </h2>
              <table style="width: 100%; font-size: 14px; margin-bottom: 20px;">
                <tr><td style="width: 140px; color: #68707C;"><strong>Service Type:</strong></td><td>${serviceType.toUpperCase()}</td></tr>
                ${payload.placement ? `<tr><td style="color: #68707C;"><strong>Placement:</strong></td><td>${payload.placement}</td></tr>` : ''}
                ${payload.fabric ? `<tr><td style="color: #68707C;"><strong>Garment Fabric:</strong></td><td>${payload.fabric}</td></tr>` : ''}
                ${payload.machine_format ? `<tr><td style="color: #68707C;"><strong>Machine Format:</strong></td><td>${payload.machine_format}</td></tr>` : ''}
                ${payload.turnaround ? `<tr><td style="color: #68707C;"><strong>Turnaround:</strong></td><td>${payload.turnaround}</td></tr>` : ''}
                ${payload.patch_style ? `<tr><td style="color: #68707C;"><strong>Patch Style:</strong></td><td>${payload.patch_style}</td></tr>` : ''}
                ${payload.patch_border ? `<tr><td style="color: #68707C;"><strong>Patch Border:</strong></td><td>${payload.patch_border}</td></tr>` : ''}
                ${payload.patch_backing ? `<tr><td style="color: #68707C;"><strong>Patch Backing:</strong></td><td>${payload.patch_backing}</td></tr>` : ''}
                ${payload.quantity ? `<tr><td style="color: #68707C;"><strong>Quantity / Units:</strong></td><td>${payload.quantity}</td></tr>` : ''}
                ${payload.apparel_decoration_method ? `<tr><td style="color: #68707C;"><strong>Decoration Method:</strong></td><td>${payload.apparel_decoration_method}</td></tr>` : ''}
                ${payload.apparel_garment_type ? `<tr><td style="color: #68707C;"><strong>Garment Blank:</strong></td><td>${payload.apparel_garment_type}</td></tr>` : ''}
                ${payload.target_deadline ? `<tr><td style="color: #68707C;"><strong>Target Deadline:</strong></td><td>${payload.target_deadline}</td></tr>` : ''}
                ${fileAttachment ? `<tr><td style="color: #68707C;"><strong>Artwork File:</strong></td><td>${fileAttachment.filename} (Attached)</td></tr>` : '<tr><td style="color: #68707C;"><strong>Artwork File:</strong></td><td>None attached / Text consultation</td></tr>'}
              </table>

              ${payload.production_notes ? `
                <h2 style="font-size: 16px; margin-top: 0; color: #0F1318; border-bottom: 1px solid #E5E2D9; padding-bottom: 8px;">
                  Production Notes & Instructions
                </h2>
                <div style="background-color: #FFFFFF; padding: 12px; border: 1px solid #E5E2D9; border-radius: 4px; font-size: 13px; line-height: 1.5; white-space: pre-wrap;">
                  ${payload.production_notes}
                </div>
              ` : ''}
            </div>

            <div style="background-color: #0F1318; padding: 16px; text-align: center; font-size: 11px; color: #68707C;">
              Meridian Stitchworks Commercial B2B Desk • Precision in Every Stitch. Quality in Every Patch.
            </div>
          </div>
        `;

        const emailPayload: Record<string, any> = {
          from: 'Meridian Stitchworks Quotes <onboarding@resend.dev>', // or custom verified domain
          to: ['quotes@meridianstitchworks.com'],
          reply_to: email,
          subject: `[Quote Request ${ticketRef}] ${serviceType.toUpperCase()} - ${businessName}`,
          html: emailHtml,
        };

        if (fileAttachment) {
          emailPayload.attachments = [
            {
              filename: fileAttachment.filename,
              content: fileAttachment.content,
            },
          ];
        }

        const resendResponse = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${resendApiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(emailPayload),
        });

        if (!resendResponse.ok) {
          const errText = await resendResponse.text();
          console.error('[Quote API] Resend API error:', errText);
        } else {
          console.log(`[Quote API] Quote notification dispatched via Resend for ticket ${ticketRef}`);
        }
      } catch (emailErr) {
        console.error('[Quote API] Error sending email via Resend:', emailErr);
      }
    } else {
      console.log(`[Quote API] RESEND_API_KEY not configured. Recorded quote ${ticketRef} for ${email} in memory.`);
    }

    return new Response(
      JSON.stringify({
        success: true,
        reference: ticketRef,
        message: 'Your commercial quote request has been received. Our team will review the specifications and reply within 1–2 business hours.',
      }),
      {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  } catch (err: any) {
    console.error('[Quote API] Unexpected error handling quote request:', err);
    return new Response(
      JSON.stringify({
        success: false,
        error: 'An internal error occurred while processing your request. Please try again or email quotes@meridianstitchworks.com directly.',
      }),
      {
        status: 500,
        headers: { 'Content-Type': 'application/json' },
      }
    );
  }
};
