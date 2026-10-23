import { PolicyPage } from "@/components/ui/PolicyPage";
import { pageMetadata } from "@/lib/seo";
import { vaccinationPolicy as policy } from "@content/policies";

export const metadata = pageMetadata({ title: policy.seoTitle, absoluteTitle: true, description: policy.description, path: policy.path });

export default function VaccinationPolicyPage() {
  return <PolicyPage policy={policy} related={{ href: "/workplace-policy", label: "Remote Workplace Policy" }} />;
}
