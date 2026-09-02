# SkillSwap Server

The Express and MongoDB API for SkillSwap. It owns marketplace data, authorization, business rules, and payment verification for the deployed Next.js client.

**Live API:** [https://skillswap-server-eight.vercel.app](https://skillswap-server-eight.vercel.app)  
**Live client:** [https://skillswap-client-bice.vercel.app](https://skillswap-client-bice.vercel.app)

## Features

- Better Auth JWT verification through the client's JWKS endpoint
- Client, Freelancer, and Admin authorization with blocked-user enforcement
- Task, proposal, delivery, review, payment, profile, and admin APIs
- Ownership checks and workflow-state validation
- Unique proposal and marketplace query indexes
- Stripe Checkout creation with idempotent, server-side payment confirmation
- Health, marketplace statistics, and freelancer discovery endpoints

## Main endpoints

- `GET /health`
- `GET /api/tasks`
- `GET /api/freelancers`
- `GET /api/stats`
- `/api/users`, `/api/proposals`, `/api/payments`, and `/api/reviews`

Protected operations require a Better Auth bearer token and the appropriate role.

## Local setup

```bash
npm install
copy .env.example .env
npm run dev
```

Fill in `.env` using the variable names documented in `.env.example`. Never commit real credentials.

## Verification

```bash
npm run check
npm test
```

Optional seed data can be installed with `npm run seed` after the three test accounts exist in Better Auth.
