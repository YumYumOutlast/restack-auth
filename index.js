const express = require('express')
const { createClient } = require('@supabase/supabase-js')
const { Resend } = require('resend')

const app = express()
app.use(express.urlencoded({ extended: true }))
app.use(express.json())

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
)

const resend = new Resend(process.env.RESEND_API_KEY)

const TIER_RANK = { free: 1, starter: 2, playbook: 3, operator: 4 }

const PERMALINK_TO_TIER = {
  FlowState: 'free',
  FlowStateStarterKit: 'starter',
  AIProofPlaybook: 'playbook',
  AutomationConsultant: 'operator',
}

function getTierFromPermalink(permalink) {
  return PERMALINK_TO_TIER[permalink] || 'free'
}

function tierBadgeColor(tier) {
  return { free: '#6b7280', starter: '#3b82f6', playbook: '#8b5cf6', operator: '#00D4AA' }[tier] || '#6b7280'
}

function tierLabel(tier) {
  return tier.charAt(0).toUpperCase() + tier.slice(1)
}

async function sendMagicLink(email, tier) {
  const { data, error } = await supabase.auth.admin.generateLink({
    type: 'magiclink',
    email,
    options: { redirectTo: 'https://therestack.vercel.app/auth/callback' },
  })
  if (error) throw error

  const magicLink = data.properties?.action_link
  const badgeColor = tierBadgeColor(tier)
  const label = tierLabel(tier)

  await resend.emails.send({
    from: process.env.FROM_EMAIL || 'noreply@therestack.ai',
    to: email,
    subject: `You're in. Access The Restack →`,
    html: `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background-color:#111118;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#111118;padding:40px 20px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color:#111118;border:1px solid #1a1a24;border-radius:16px;padding:48px 40px;max-width:600px;">
        <tr><td>
          <p style="color:#00D4AA;font-size:22px;font-weight:700;margin:0 0 4px 0;letter-spacing:-0.5px;">✦ The Restack</p>
          <p style="color:#374151;font-size:12px;margin:0 0 40px 0;text-transform:uppercase;letter-spacing:1px;">Your access is ready</p>

          <h1 style="color:#ffffff;font-size:32px;font-weight:700;margin:0 0 16px 0;line-height:1.2;">You're in.</h1>
          <p style="color:#9ca3af;font-size:16px;margin:0 0 32px 0;line-height:1.6;">Your account has been created. Click below to access The Restack — no password needed.</p>

          <div style="margin:0 0 32px 0;">
            <span style="background-color:${badgeColor}20;color:${badgeColor};border:1px solid ${badgeColor}50;border-radius:20px;padding:5px 16px;font-size:13px;font-weight:600;">${label} Tier</span>
          </div>

          <a href="${magicLink}" style="display:inline-block;background-color:#00D4AA;color:#111118;font-weight:700;font-size:16px;padding:16px 32px;border-radius:10px;text-decoration:none;letter-spacing:-0.3px;">Access The Restack →</a>

          <p style="color:#4b5563;font-size:13px;margin:32px 0 0 0;line-height:1.6;">This link expires in 1 hour and can only be used once.<br>If you didn't purchase from The Restack, you can safely ignore this email.</p>
        </td></tr>
      </table>
      <p style="color:#374151;font-size:12px;margin:24px 0 0 0;">The Restack · therestack.vercel.app</p>
    </td></tr>
  </table>
</body>
</html>`,
  })
}

async function sendUpgradeEmail(email, tier) {
  const label = tierLabel(tier)

  await resend.emails.send({
    from: process.env.FROM_EMAIL || 'noreply@therestack.ai',
    to: email,
    subject: `Your Restack access just got upgraded`,
    html: `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background-color:#111118;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background-color:#111118;padding:40px 20px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background-color:#111118;border:1px solid #1a1a24;border-radius:16px;padding:48px 40px;max-width:600px;">
        <tr><td>
          <p style="color:#00D4AA;font-size:22px;font-weight:700;margin:0 0 40px 0;">✦ The Restack</p>
          <h1 style="color:#ffffff;font-size:28px;font-weight:700;margin:0 0 16px 0;">You've been upgraded to ${label}.</h1>
          <p style="color:#9ca3af;font-size:16px;margin:0 0 32px 0;line-height:1.6;">Your account has been upgraded. Log in to access your new content.</p>
          <a href="https://therestack.vercel.app/login" style="display:inline-block;background-color:#00D4AA;color:#111118;font-weight:700;font-size:16px;padding:16px 32px;border-radius:10px;text-decoration:none;">Log in to The Restack →</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`,
  })
}

async function createOrUpdateUser(email, tier, orderId) {
  const { data: { users }, error: listError } = await supabase.auth.admin.listUsers()
  if (listError) throw listError

  const existingUser = users.find((u) => u.email === email)

  if (!existingUser) {
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email,
      email_confirm: true,
    })
    if (createError) throw createError

    const { error: profileError } = await supabase.from('profiles').insert({
      id: created.user.id,
      email,
      tier,
      gumroad_order_id: orderId,
    })
    if (profileError) throw profileError

    await sendMagicLink(email, tier)
    console.log(`[restack-auth] Created user ${email} → tier: ${tier}`)
  } else {
    const { data: profile, error: fetchError } = await supabase
      .from('profiles')
      .select('tier')
      .eq('id', existingUser.id)
      .single()
    if (fetchError) throw fetchError

    const currentRank = TIER_RANK[profile.tier] ?? 0
    const newRank = TIER_RANK[tier] ?? 0

    if (newRank > currentRank) {
      const { error: updateError } = await supabase
        .from('profiles')
        .update({ tier, gumroad_order_id: orderId })
        .eq('id', existingUser.id)
      if (updateError) throw updateError

      await sendUpgradeEmail(email, tier)
      console.log(`[restack-auth] Upgraded ${email}: ${profile.tier} → ${tier}`)
    } else {
      console.log(`[restack-auth] ${email} already on ${profile.tier}, no upgrade needed`)
    }
  }
}

// ── Routes ────────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'restack-auth' })
})

app.post('/webhook/gumroad', async (req, res) => {
  try {
    const { product_permalink, email, sale_id, test } = req.body

    if (test === 'true') {
      console.log('[restack-auth] Test webhook received, skipping')
      return res.sendStatus(200)
    }

    const tier = getTierFromPermalink(product_permalink)
    console.log(`[restack-auth] Sale: ${email} | ${product_permalink} → ${tier}`)

    await createOrUpdateUser(email, tier, sale_id)
    res.sendStatus(200)
  } catch (err) {
    console.error('[restack-auth] Webhook error:', err)
    res.status(500).json({ error: err.message })
  }
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => console.log(`[restack-auth] Listening on port ${PORT}`))
