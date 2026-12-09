import Link from "next/link";

export const metadata = { title: "Privacy policy" };

const UPDATED = "December 9, 2026";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-lg border border-line bg-surface p-4">
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted">{children}</div>
    </section>
  );
}

const list = "list-disc space-y-1 pl-5";

export default function PrivacyPage() {
  const contact = process.env.SUPPORT_EMAIL ?? "support@esbet.online";
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 font-display text-3xl font-bold uppercase tracking-wide">Privacy policy</h1>
      <p className="mb-6 text-sm leading-relaxed text-muted">
        Last updated {UPDATED}. This policy explains what ESBet collects when you use this site or the installed app,
        why we collect it, and the choices you have.
      </p>
      <div className="space-y-3">
        <Section id="collect" title="What we collect">
          <ul className={list}>
            <li>
              <span className="text-ink">Account details:</span> your name, mobile number, email address and a
              password. Your password is stored only in scrambled (hashed) form; we cannot read it.
            </li>
            <li>
              <span className="text-ink">Betting activity:</span> the bets you place, their results, bonuses and free
              bets, and your referral code and who you referred.
            </li>
            <li>
              <span className="text-ink">Payments:</span> your deposits and withdrawals, the transfer reference or
              transaction hash you give us for a deposit, and the bank account or crypto wallet details you enter to
              be paid a withdrawal.
            </li>
            <li>
              <span className="text-ink">Device details:</span> a sign-in cookie that keeps you logged in and, if you
              turn on notifications, the address your browser gives us to deliver them.
            </li>
            <li>
              <span className="text-ink">Technical records:</span> our hosting provider logs requests to the site,
              including IP address and browser type, to keep it secure and running.
            </li>
          </ul>
        </Section>

        <Section id="use" title="How we use it">
          <ul className={list}>
            <li>To open and secure your account, and to confirm you are old enough to bet.</li>
            <li>To take and settle your bets, and to credit deposits and pay withdrawals.</li>
            <li>To send you account emails (verification and password reset codes) and, if you opt in, bet result notifications.</li>
            <li>To prevent fraud, duplicate accounts and abuse of bonuses, and to meet our legal obligations.</li>
          </ul>
          <p>We do not sell your personal information, and we do not use it for third-party advertising.</p>
        </Section>

        <Section id="cookies" title="Cookies and storage on your device">
          <p>
            We use one essential cookie to keep you signed in. Your bet slip and a few display preferences are saved in
            your browser&apos;s own storage and stay on your device. We do not use advertising or cross-site tracking
            cookies.
          </p>
        </Section>

        <Section id="share" title="Who we share it with">
          <p>We share information only with companies that help us run the service, and only what each one needs:</p>
          <ul className={list}>
            <li>Our website hosting and database providers, which store the data described above.</li>
            <li>Our email delivery provider, which receives your email address to send you account messages.</li>
            <li>Your browser&apos;s notification service (for example Google or Apple), if you turn notifications on.</li>
            <li>Banks and payment or crypto networks, when we send you a withdrawal.</li>
          </ul>
          <p>
            We may also disclose information when the law requires it, or to investigate fraud and protect our
            customers and our service.
          </p>
        </Section>

        <Section id="keep" title="How long we keep it">
          <p>
            We keep your account, betting and payment records for as long as your account is open and for as long
            afterwards as financial, tax and gambling rules require. Sign-in sessions and verification codes expire
            automatically.
          </p>
        </Section>

        <Section id="rights" title="Your choices and rights">
          <ul className={list}>
            <li>You can see your bets and transactions at any time under My Bets and Wallet.</li>
            <li>You can change your email address and turn notifications on or off in your wallet, under Account.</li>
            <li>
              You can ask us for a copy of your information, to correct it, or to close your account and delete it.
              Some records must be kept where the law requires.
            </li>
            <li>
              Residents of some US states, including California, have additional rights under state privacy laws: to
              know what is collected, to have it deleted or corrected, and not to be treated differently for using
              these rights.
            </li>
          </ul>
        </Section>

        <Section id="security" title="Security">
          <p>
            Connections to the site are encrypted, passwords are hashed, and staff access to customer records is
            limited and logged. No system is perfectly secure, so use a password you do not use anywhere else.
          </p>
        </Section>

        <Section id="age" title="Age">
          <p>
            ESBet is for adults only. We do not knowingly collect information from anyone under the legal betting age.
            If you believe a minor has opened an account, tell us and we will close it.
          </p>
        </Section>

        <Section id="changes" title="Changes and contact">
          <p>
            If we change this policy we will update the date at the top of this page. For any privacy question or
            request,{" "}
            {contact ? (
              <>
                email{" "}
                <a href={`mailto:${contact}`} className="font-semibold text-ink hover:text-volt">
                  {contact}
                </a>
                .
              </>
            ) : (
              "contact our support team."
            )}{" "}
            See also our{" "}
            <Link href="/responsible-gaming" className="font-semibold text-ink hover:text-volt">
              responsible gaming
            </Link>{" "}
            page.
          </p>
        </Section>
      </div>
    </div>
  );
}
