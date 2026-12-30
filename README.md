# SkillSwap API

[![CI](https://github.com/ajshahria/SkillSwap-server/actions/workflows/ci.yml/badge.svg)](https://github.com/ajshahria/SkillSwap-server/actions/workflows/ci.yml)

Express 5 and MongoDB API for [SkillSwap](https://github.com/ajshahria/SkillSwap), a freelance micro-task marketplace. It owns authorization, the project workflow and payments.

**Live API:** <https://skillswap-server-eight.vercel.app> · **Live app:** <https://skillswap-client-bice.vercel.app>

## The interesting parts

**Payments that survive retries and races** ([fulfillment.js](src/services/fulfillment.js)). Stripe can deliver a webhook more than once, and the success page confirms the same payment. Both call one function that runs in a MongoDB transaction, with a unique index on the payment id. If two proposals for one task are paid at the same moment, one wins and the other is refunded. If that refund fails, the webhook returns an error so Stripe retries it.

**A workflow enforced by the database** ([projects.js](src/routes/projects.js)). Each step updates the task only if it is still in the expected state, so a double click or stale tab gets a `409` instead of corrupting data.

```mermaid
stateDiagram-v2
    [*] --> Open: client posts task
    Open --> InProgress: proposal accepted and paid, funds held
    InProgress --> Submitted: freelancer delivers
    Submitted --> InProgress: client requests changes
    Submitted --> Completed: client approves, funds released
```

**One event log, three features** ([events.js](src/services/events.js)). The project timeline, messages and notifications are different queries over one append-only collection.

**Explainable matching** ([matching.js](src/matching.js)). Recommendations return the skills that matched as well as a score.

## Security

- Tokens are verified against the client's JWKS endpoint. Role and blocked state are read from the database on every request.
- Public responses are built from explicit field lists, so emails and paid deliverables cannot leak by accident.
- Webhook signatures are checked against the raw request body.
- Demo accounts are flagged: the demo admin is read-only and sees masked emails.

## Known limits

- "Held" and "released" funds are a ledger. Real payouts would need Stripe Connect.
- Funds are not released automatically if a client never responds.
- The monthly proposal limit is a count followed by an insert, so simultaneous requests could exceed it by one.

## Run it

No database needed, starts with demo data in memory:

```bash
npm install
npm run dev:memory
```

Against your own MongoDB (a replica set, such as Atlas, because transactions need one):

```bash
cp .env.example .env
npm run dev
npm run seed   # creates or resets the demo accounts only
```

Point a Stripe webhook at `/api/webhooks/stripe` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `customer.subscription.deleted`, then set `STRIPE_WEBHOOK_SECRET`. Without it, payments are still confirmed when the client returns from Stripe.

## Tests

```bash
npm test
```

The suite runs the real app against an in-memory MongoDB replica set and a real JWKS endpoint. Only outgoing Stripe calls are stubbed.
