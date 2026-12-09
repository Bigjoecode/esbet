import Icon from "@/components/Icon";

export const metadata = { title: "Responsible gaming" };

const TIPS = [
  ["Set a budget first", "Decide what you can afford to lose before you start, and stop when you reach it."],
  ["Never chase losses", "Raising stakes to win money back is the fastest way to lose more."],
  ["Keep it a pastime", "Betting is entertainment, not a way to earn income or pay debts."],
  ["Take breaks", "Step away regularly, and do not bet when you are upset, tired or have been drinking."],
  ["Adults only", "You must be of legal betting age where you live: 21 in most US states. Keep your account away from minors."],
];

export default function ResponsibleGamingPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-2 flex items-center gap-2 font-display text-3xl font-bold uppercase tracking-wide">
        <Icon name="shield" size={28} className="text-volt" /> Responsible gaming
      </h1>
      <p className="mb-6 text-sm leading-relaxed text-muted">
        Betting should stay fun. These habits help keep it that way.
      </p>
      <ul className="space-y-3">
        {TIPS.map(([title, body]) => (
          <li key={title} className="rounded-lg border border-line bg-surface p-4">
            <h2 className="text-base font-semibold">{title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{body}</p>
          </li>
        ))}
      </ul>
      <section aria-labelledby="help" className="mt-6 rounded-lg border border-gold/40 bg-gold/10 p-4">
        <h2 id="help" className="text-base font-semibold text-gold">
          Worried about your betting?
        </h2>
        <p className="mt-1 text-sm leading-relaxed">
          If betting is causing stress, debt or arguments, talk to someone you trust. Free, confidential help is
          available in the United States 24 hours a day from the National Problem Gambling Helpline:
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed">
          <li>
            Call{" "}
            <a href="tel:18004262537" className="font-semibold hover:text-volt">
              1-800-GAMBLER (1-800-426-2537)
            </a>
          </li>
          <li>
            Text{" "}
            <a href="sms:800426" className="font-semibold hover:text-volt">
              800GAM (800426)
            </a>
          </li>
          <li>
            Chat at{" "}
            <a href="https://www.1800gamblerchat.org" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-volt">
              1800gamblerchat.org
            </a>
          </li>
          <li>
            Find a meeting through{" "}
            <a href="https://www.gamblersanonymous.org" target="_blank" rel="noopener noreferrer" className="font-semibold hover:text-volt">
              Gamblers Anonymous
            </a>
          </li>
        </ul>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Outside the United States, contact a gambling support service in your country.
        </p>
      </section>
    </div>
  );
}
