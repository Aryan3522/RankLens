import { useEffect } from "react";
import { MarketingNav } from "@/components/marketing/MarketingNav";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { BrowserShowcaseStage } from "@/components/marketing/BrowserShowcaseStage";
import { HowItWorksSection } from "@/components/marketing/sections/HowItWorksSection";
import { FeaturesBentoSection } from "@/components/marketing/sections/FeaturesBentoSection";
import { TestimonialsSection } from "@/components/marketing/sections/TestimonialsSection";
import { PricingSection } from "@/components/marketing/sections/PricingSection";
import { AboutFaqSection } from "@/components/marketing/sections/AboutFaqSection";
import { FinalCTASection } from "@/components/marketing/sections/FinalCTASection";
import { FAQS } from "@/components/marketing/data";

/**
 * Focused SEO Analyser homepage:
 * 1. Website Analyser + Live Scroll-Synced Product Workspace
 * 2. Essential SEO & AI Audit Capabilities
 * 3. Reasonable Pricing Plans
 * 4. Genuine Community Feedback (what users like & what we can improve)
 * 5. Methodology, FAQ & Closing Analyzer CTA
 */
export default function MarketingHome() {
  useEffect(() => {
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.setAttribute("data-faq-schema", "true");
    script.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    });
    document.head.appendChild(script);
    return () => script.remove();
  }, []);

  return (
    <div className="mkt-page flex min-h-screen flex-col">
      <MarketingNav />
      <main className="flex-1">
        <BrowserShowcaseStage />
        <HowItWorksSection />
        <FeaturesBentoSection />
        <PricingSection />
        <TestimonialsSection />
        <AboutFaqSection />
        <FinalCTASection />
      </main>
      <MarketingFooter />
    </div>
  );
}
