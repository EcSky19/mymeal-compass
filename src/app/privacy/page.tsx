import type { Metadata } from "next";
import Link from "next/link";
import { Compass } from "lucide-react";

export const metadata: Metadata = { title: "Privacy policy" };

/** Public page: linked from sign-in, and used as the privacy and data-deletion URL for Google and Facebook sign-in. */
export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10">
      <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold"><Compass className="size-6 text-olive" /> MyMeal Compass</Link>
      <article className="mt-8 space-y-5 text-sm leading-relaxed [&_h2]:mt-8 [&_h2]:font-display [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="font-display text-3xl font-semibold">Privacy policy</h1>
        <p className="text-muted">MyMeal Compass is a meal planning and food tracking app. It is not medical advice. This page explains what the app stores, who it shares data with, and how to delete it.</p>

        <h2>What we store</h2>
        <ul>
          <li>Your account: email address, and your name if you sign in with Google or Facebook.</li>
          <li>What you enter: profile, goals, health screening answers, targets, meal plans, food logs, weights, measurements, preferences and uploaded files.</li>
          <li>We do not store your location history. Find Food Near Me uses your location only for the search you ask for.</li>
        </ul>

        <h2>Sign-in with Google or Facebook</h2>
        <p>If you choose to, we receive your name, email address and an account id from Google or Facebook to create and sign in to your account. We don&apos;t post anything, read your contacts or friends, or share your nutrition data with them.</p>

        <h2>Who processes your data</h2>
        <ul>
          <li><strong>Supabase</strong> hosts the database, sign-in and file storage.</li>
          <li><strong>Anthropic (Claude)</strong> processes the text, photos or documents you send to AI features, together with your targets and food preferences. Your health screening answers, weight history and account details are not sent.</li>
          <li><strong>Google Maps</strong> receives your approximate location (about 100 m) and the kind of place when you search for food nearby. Never your health or food data.</li>
          <li><strong>Open Food Facts</strong> and <strong>USDA FoodData Central</strong> receive the food name or barcode you search for.</li>
        </ul>
        <p>We don&apos;t sell your data or use it for advertising.</p>

        <h2 id="delete">Export or delete your data</h2>
        <p>Sign in, open <strong>Settings &amp; profile</strong> (under More on a phone), then choose <strong>Export my data</strong> for a copy, or <strong>Delete account</strong>. Deleting your account permanently removes your account, meal plans, logs, weights and uploaded files. If you signed in with Facebook or Google you can also remove the app from that account&apos;s settings; doing so doesn&apos;t delete your data here, so use Delete account as well.</p>

        <h2>Changes</h2>
        <p>If this policy changes, the updated version will be posted on this page.</p>
      </article>
    </div>
  );
}
