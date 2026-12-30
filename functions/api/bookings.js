const SLOT_TIMES = ['09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00'];
const SERVICES = {
  cut: { name: 'Cut', price: 65 },
  cut_beard: { name: 'Cut & Beard Trim', price: 75 }
};
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0,10) === value;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nzToday = () => new Intl.DateTimeFormat('en-CA', { timeZone:'Pacific/Auckland', year:'numeric', month:'2-digit', day:'2-digit' }).format(new Date());
const nzDateLabel = value => new Date(`${value}T12:00:00+13:00`).toLocaleDateString('en-NZ', { timeZone:'Pacific/Auckland', weekday:'long', day:'numeric', month:'long', year:'numeric' });

async function sendEmail(env, to, subject, html) {
  if (!env.RESEND_API_KEY || !env.FROM_EMAIL) throw new Error('Email is not configured: RESEND_API_KEY and FROM_EMAIL are required.');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.FROM_EMAIL, to: [to], subject, html })
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `Resend returned ${response.status}`);
  return body;
}

export async function onRequestGet({ request, env }) {
  try {
    const url = new URL(request.url);
    const month = url.searchParams.get('month') || '';
    if (!/^\d{4}-\d{2}$/.test(month)) return json({ success:false, error:'A valid month is required.' }, 400);
    const [year, mm] = month.split('-').map(Number);
    if (mm < 1 || mm > 12) return json({ success:false, error:'Invalid month.' }, 400);
    const first = `${month}-01`;
    const last = new Date(Date.UTC(year, mm, 0)).toISOString().slice(0,10);
    const result = await env.DB.prepare(`SELECT booking_date, booking_time FROM barbershop_bookings WHERE status = 'confirmed' AND booking_date BETWEEN ? AND ? ORDER BY booking_date, booking_time`).bind(first,last).all();
    return json({ success:true, bookings:result.results || [] });
  } catch (error) {
    console.error('Booking availability error:', error);
    return json({ success:false, error:'Unable to load appointment availability.' }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  try {
    const data = await request.json();
    if (data.website) return json({ success:true }); // honeypot
    const date = String(data.booking_date || '');
    const time = String(data.booking_time || '');
    const service = SERVICES[String(data.service || '')];
    const name = String(data.full_name || '').trim();
    const address = String(data.address || '').trim();
    const phone = String(data.phone || '').replace(/[\s()-]/g,'');
    const email = String(data.email || '').trim().toLowerCase();
    const notes = String(data.notes || '').trim();
    if (!validDate(date)) return json({ success:false, error:'Please select a valid appointment date.' }, 400);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    if (weekday === 0) return json({ success:false, error:'Appointments are available Monday to Saturday only.' }, 400);
    if (date < nzToday()) return json({ success:false, error:'Please choose a future date.' }, 400);
    if (!SLOT_TIMES.includes(time)) return json({ success:false, error:'Please select an available appointment time.' }, 400);
    if (!service) return json({ success:false, error:'Please select a service.' }, 400);
    if (name.length < 2 || name.length > 120) return json({ success:false, error:'Please enter your full name.' }, 400);
    if (address.length < 8 || address.length > 250) return json({ success:false, error:'Please enter your full New Zealand address.' }, 400);
    if (!/^(?:\+64|0)2\d{7,9}$/.test(phone)) return json({ success:false, error:'Please enter a valid New Zealand mobile number.' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return json({ success:false, error:'Please enter a valid email address.' }, 400);
    if (notes.length > 1000) return json({ success:false, error:'Please shorten your booking notes.' }, 400);

    // A unique database index on (booking_date, booking_time) makes this insert atomic:
    // only one request can reserve a given barber/time slot, even if requests arrive together.
    let inserted;
    try {
      inserted = await env.DB.prepare(`INSERT INTO barbershop_bookings (booking_date, booking_time, service, service_price, full_name, address, phone, email, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed')`).bind(date,time,service.name,service.price,name,address,phone,email,notes).run();
    } catch (error) {
      const message = String(error?.message || error);
      if (/UNIQUE constraint failed|barbershop_bookings_slot_unique/i.test(message)) return json({ success:false, error:'That appointment time has just been booked. Please choose another time.' }, 409);
      console.error('Booking insert error:', error);
      return json({ success:false, error:'We could not save your booking. Please try again shortly.' }, 500);
    }

    const bookingId = inserted?.meta?.last_row_id || inserted?.meta?.last_rowid || 'Saved';
    const dateLabel = nzDateLabel(date);
    const timeLabel = (() => { const [h,m]=time.split(':').map(Number); return `${h%12||12}:${String(m).padStart(2,'0')} ${h<12?'AM':'PM'}`; })();
    const safe = { name:escapeHtml(name), address:escapeHtml(address), phone:escapeHtml(phone), email:escapeHtml(email), notes:escapeHtml(notes || 'None'), service:escapeHtml(service.name), date:escapeHtml(dateLabel), time:escapeHtml(timeLabel), id:escapeHtml(bookingId) };
    const customerHtml = `<div style="font-family:Arial,sans-serif;color:#171717;line-height:1.6"><h2>Your 2717 Barbershop appointment is confirmed</h2><p>Kia ora ${safe.name},</p><p>Your appointment with Ken has been booked.</p><table cellpadding="7" cellspacing="0" style="border-collapse:collapse"><tr><td><b>Service</b></td><td>${safe.service} — NZD $${service.price}</td></tr><tr><td><b>Date</b></td><td>${safe.date}</td></tr><tr><td><b>Time</b></td><td>${safe.time}</td></tr><tr><td><b>Booking reference</b></td><td>${safe.id}</td></tr></table><p>If you need to change your appointment, please reply to this email or contact the barbershop.</p><p>2717 Barbershop</p></div>`;
    const adminTo = env.ADMIN_EMAIL || 'reginaldroy.marcoso@yahoo.com';
    const adminHtml = `<div style="font-family:Arial,sans-serif;color:#171717;line-height:1.6"><h2>New 2717 Barbershop booking</h2><table cellpadding="7" cellspacing="0" style="border-collapse:collapse"><tr><td><b>Booking reference</b></td><td>${safe.id}</td></tr><tr><td><b>Customer</b></td><td>${safe.name}</td></tr><tr><td><b>Address</b></td><td>${safe.address}</td></tr><tr><td><b>Mobile</b></td><td>${safe.phone}</td></tr><tr><td><b>Email</b></td><td>${safe.email}</td></tr><tr><td><b>Service</b></td><td>${safe.service} — NZD $${service.price}</td></tr><tr><td><b>Date</b></td><td>${safe.date}</td></tr><tr><td><b>Time</b></td><td>${safe.time}</td></tr><tr><td><b>Notes</b></td><td>${safe.notes}</td></tr></table></div>`;
    const mailResults = await Promise.allSettled([
      sendEmail(env,email,'Your 2717 Barbershop appointment is confirmed',customerHtml),
      sendEmail(env,adminTo,`New barbershop booking: ${name} — ${date} ${time}`,adminHtml)
    ]);
    const customerEmailSent = mailResults[0].status === 'fulfilled';
    const adminEmailSent = mailResults[1].status === 'fulfilled';
    if (!customerEmailSent) console.error('Customer booking email failed:', mailResults[0].reason);
    if (!adminEmailSent) console.error('Admin booking email failed:', mailResults[1].reason);
    return json({ success:true, booking_id:bookingId, customer_email_sent:customerEmailSent, admin_email_sent:adminEmailSent, email_notice: customerEmailSent && adminEmailSent ? null : 'Your appointment is saved, but one or more emails could not be sent. The barbershop can still see the booking in the database.' });
  } catch (error) {
    console.error('Booking request error:', error);
    return json({ success:false, error:'Something went wrong processing your booking. Please try again.' }, 500);
  }
}
