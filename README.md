# SUPER HEALTH Web App — Version 3

SUPER HEALTH v3 is a more complete health-tracking and nutrition web application.

## Included
- Responsive dashboard
- Vitals entry: heart rate, breathing rate, blood pressure, SpO2, temperature
- Height, weight, BMI and estimated calorie/protein calculations
- Symptom tracking
- Nutrition page
- OpenAI health-information assistant
- Account registration/login/logout
- PostgreSQL measurement history
- Trend charts
- CSV export
- Browser draft storage
- Privacy/security guidance
- Safety notices and emergency red-flag guidance

## Run locally

1. Install Node.js 20+.
2. Install dependencies:
   npm install
3. Create a PostgreSQL database called `super_health`.
4. Run the SQL in `schema.sql`.
5. Copy `.env.example` to `.env` and configure:
   OPENAI_API_KEY=...
   DATABASE_URL=postgresql://...
   JWT_SECRET=<long random secret>
   OPENAI_MODEL=gpt-5.6-luna
6. Start:
   npm start
7. Open:
   http://localhost:3000

## Production deployment

A practical architecture is:
Frontend/static app + Node/Express API + managed PostgreSQL + OpenAI API.
Set secrets in the hosting provider's environment-variable/secret store.
Do not put OPENAI_API_KEY in HTML, CSS or browser JavaScript.

The app can be deployed using a connected app platform such as Lovable, Vercel, Render or Railway. A connected platform account is required to produce a public URL.

## Recommended production hardening
- HTTPS
- Strong random JWT secret and cookie configuration
- Rate limiting on authentication and AI endpoints
- Email verification and password reset
- Input validation and security headers
- Database backups and restore tests
- Encryption and strict access control for sensitive health data
- Audit logging where appropriate
- Consent, privacy policy and data deletion/export controls
- Legal/regulatory review before positioning the software as a medical device
- Formal validation for any hardware/wearable measurements

## Medical-device boundary

This app records user-entered data and offers educational information. It must not claim that a normal webcam/browser/phone camera reliably measures blood pressure, SpO2, or blood circulation without suitable validated hardware and clinical/regulatory validation.

## AI boundary

AI responses are general health information only. The app must not present them as a diagnosis, prescription, or individualized medical treatment plan.
