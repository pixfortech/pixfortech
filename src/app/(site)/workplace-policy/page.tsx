import { PolicyPage } from "@/components/ui/PolicyPage";
import { pageMetadata } from "@/lib/seo";
import { workplacePolicy as policy } from "@content/policies";

export const metadata = pageMetadata({ title: policy.seoTitle, absoluteTitle: true, description: policy.description, path: policy.path });

export default function WorkplacePolicyPage() {
  return <PolicyPage policy={policy} related={{ href: "/vaccination-policy", label: "Vaccination Policy" }} />;
}
