# Klassroot
        
KLASSROOT ("Rooted in knowledge. Growing your future.") is a Nigerian learning platform, live at www.klassroot.com (formerly called Job Arena; never call it CHATZAPP or Job Arena).

What it offers: live classes and courses taught by admin-approved tutors, exams and verifiable certificates, lesson quizzes with spaced-repetition review, tutor profiles and verified-enrolment course reviews, the Quiz Arena (qualifying round, then an automatic head-to-head knockout bracket), earning from partner offerwalls, Naira wallets (Paystack deposits, bank withdrawals, PayPal/USDT paid by hand), referrals, a customer support desk (admin-recruited representatives), and text chat with photo sharing and class discussion boards. Voice and video calls and micro tasks were removed.

Roles: members (everyone signs up the same way), tutors (approved by admin), customer service representatives (added by admin), and the admin/owner. Service fee: 25% on class, course, exam and certificate fees paid to tutors.

Brand: Klassroot. Palette: royal blue (brand, primary actions), gold (money, balances, highlights), green (success). The logo is a tree growing from an open book.


Made with Floot.

# Instructions

For security reasons, the `env.json` file is not pre-populated — you will need to generate or retrieve the values yourself.  

For **JWT secrets**, generate a value with:  

```
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Then paste the generated value into the appropriate field.  

For the **Floot Database**, download your database content as a gzipped pg_dump (.sql.gz) from the cog icon in the database view (right pane -> data -> floot data base -> cog icon on the left of the name), restore it into your own PostgreSQL database (gunzip -c database-dump.sql.gz | psql <connection string>), and then fill in the connection string value.  

**Note:** Floot OAuth will not work in self-hosted environments.  

For other external services, retrieve your API keys and fill in the corresponding values.  

Once everything is configured, you can build and start the service with:  

```
npm install -g pnpm
pnpm install
pnpm vite build
pnpm tsx server.ts
```
