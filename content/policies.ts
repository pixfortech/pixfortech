/**
 * Public workplace policies, written for LinkedIn's workplace-policy fields,
 * candidates and reviewers. British English. Structured so the page can
 * number sections, build the contents list and anchor every heading.
 *
 * `updated` is the publication date of the current wording. Change it only
 * when the policy text materially changes; never derive it from the clock.
 * Nothing here may promise benefits, hours, equipment, allowances or
 * entitlements that the company has not approved.
 */

export type PolicyBlock =
  | { p: string }
  | { list: string[]; lead?: string }
  /** A line that carries the section's point, set apart from the body. */
  | { note: string };

export type PolicySection = { id: string; title: string; blocks: PolicyBlock[] };

export type Policy = {
  path: "/workplace-policy" | "/vaccination-policy";
  /** Full document title, used verbatim (no site-name template). */
  seoTitle: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  pipLine: string;
  /** ISO date of the current wording, and the same date for display. */
  updated: { iso: string; label: string };
  summaryTitle: string;
  summary: { label: string; value: string }[];
  sections: PolicySection[];
};

const PUBLISHED = { iso: "2026-10-23", label: "23 October 2026" };

export const workplacePolicy: Policy = {
  path: "/workplace-policy",
  seoTitle: "Remote Workplace Policy | Pixel Forge Technologies",
  description: "Learn how remote work operates at Pixel Forge Technologies, including communication, flexibility, security, collaboration and location-independent pay.",
  eyebrow: "Workplace policy",
  heading: "Good work does not need a particular postcode.",
  intro: "Pixel Forge Technologies operates with a remote-first approach. We care more about clarity, accountability and the quality of the work than where somebody happens to open their laptop.",
  pipLine: "Pixels travel surprisingly well.",
  updated: PUBLISHED,
  summaryTitle: "At a glance",
  summary: [
    { label: "Workplace model", value: "Remote" },
    { label: "Primary location", value: "Kolkata, India" },
    { label: "Location-based pay", value: "Employee location does not impact pay" },
    { label: "Collaboration model", value: "Remote-first" },
  ],
  sections: [
    {
      id: "workplace-model",
      title: "Our workplace model",
      blocks: [
        { p: "Pixel Forge Technologies operates primarily as a remote workplace." },
        { p: "Team members may work remotely from an appropriate location that allows them to carry out their responsibilities effectively, securely and professionally." },
        { p: "Remote work at Pixel Forge is not simply working away from an office. It means designing our communication, workflows and collaboration so that people can contribute properly without needing to be in the same room." },
      ],
    },
    {
      id: "what-remote-means",
      title: "What remote work means here",
      blocks: [
        {
          lead: "Our remote workplace is built around:",
          list: [
            "clear ownership of work;",
            "reliable communication;",
            "thoughtful documentation;",
            "respect for colleagues' time;",
            "accountability for deadlines and commitments;",
            "secure handling of company and client information;",
            "flexibility where the work allows it;",
            "judging work by its outcomes rather than by physical presence.",
          ],
        },
      ],
    },
    {
      id: "location-flexibility",
      title: "Location flexibility",
      blocks: [
        {
          lead: "Team members may work from a suitable remote location, provided that:",
          list: [
            "they can reliably carry out their responsibilities;",
            "they have suitable internet access and working conditions;",
            "client confidentiality and company security requirements can be maintained;",
            "their location does not prevent them from attending essential meetings or meeting agreed responsibilities;",
            "the arrangement complies with applicable employment, tax and other legal requirements.",
          ],
        },
        { p: "This is not an unrestricted right to work from anywhere in the world. A long-term move to another state or country should be discussed with the company before it happens, because legal, tax and client requirements can differ from place to place and may affect whether the arrangement can continue on the same terms." },
      ],
    },
    {
      id: "location-based-pay",
      title: "Location-based pay",
      blocks: [
        { note: "Employee location does not impact pay." },
        { p: "Pixel Forge Technologies does not reduce or increase an employee's agreed compensation simply because they work remotely from a different city or region. Compensation is based on the role, responsibilities, skills, experience and agreed employment terms, not on a geographic salary band." },
        { p: "A material change in role, employment arrangement, jurisdiction or applicable law may still require the terms of employment to be reviewed." },
      ],
    },
    {
      id: "hours-and-availability",
      title: "Working hours and availability",
      blocks: [
        { p: "Remote work includes flexibility, but it does not mean being permanently unavailable." },
        {
          lead: "Team members are expected to:",
          list: [
            "maintain the availability they have agreed;",
            "attend necessary meetings;",
            "communicate delays or absences in good time;",
            "keep the relevant colleagues informed;",
            "respect agreed deadlines and hand-offs.",
          ],
        },
        { p: "Where flexible schedules are possible, teams should agree enough overlapping time for collaboration to work." },
      ],
    },
    {
      id: "communication",
      title: "Communication",
      blocks: [
        { p: "Remote communication should favour clarity over volume." },
        {
          list: [
            "Important decisions are written down.",
            "Project information lives in the appropriate shared system, not only in private messages.",
            "Urgent matters are clearly marked as urgent.",
            "Meetings have a purpose.",
            "Written communication is preferred where it avoids an unnecessary meeting.",
            "Nobody is expected to stay constantly online merely to prove that they are working.",
          ],
        },
        { note: "We prefer useful updates to green status dots." },
      ],
    },
    {
      id: "performance",
      title: "Performance and accountability",
      blocks: [
        {
          lead: "Remote team members are assessed on:",
          list: [
            "the quality of their work;",
            "agreed deliverables;",
            "reliability;",
            "communication;",
            "collaboration;",
            "meeting deadlines;",
            "professional conduct.",
          ],
        },
        { p: "Remote work does not reduce performance expectations, and office visibility is not used as a substitute for performance." },
      ],
    },
    {
      id: "workspace",
      title: "Workspace and professionalism",
      blocks: [
        {
          lead: "Team members should keep a working environment that is reasonably:",
          list: [
            "safe;",
            "suitable for concentration;",
            "appropriate for confidential conversations;",
            "reliable for professional calls where these are required.",
          ],
        },
        { p: "Team members should take reasonable steps to prevent confidential screens, conversations or documents from being seen or heard by unauthorised people." },
      ],
    },
    {
      id: "equipment",
      title: "Equipment and connectivity",
      blocks: [
        { p: "The equipment, software, connectivity and access required for a particular role will be agreed as part of the working arrangement." },
        { p: "Team members are responsible for promptly reporting technical problems that materially affect their ability to work." },
      ],
    },
    {
      id: "information-security",
      title: "Information security",
      blocks: [
        { note: "Remote does not mean relaxed security." },
        {
          lead: "Wherever they work, team members are expected to:",
          list: [
            "use strong, unique passwords and keep them private;",
            "use multi-factor authentication wherever it is provided;",
            "use approved company systems for company and client work;",
            "keep operating systems, browsers and software up to date;",
            "lock their device whenever they step away from it;",
            "handle confidential client information only as the work requires;",
            "avoid using unsecured or shared computers for company or client work;",
            "take care on public Wi-Fi and avoid handling sensitive work on untrusted networks without appropriate protection;",
            "report a lost, stolen or compromised device or account immediately.",
          ],
        },
      ],
    },
    {
      id: "confidentiality",
      title: "Data and client confidentiality",
      blocks: [
        { p: "Client and company information must be treated with the same confidentiality standards regardless of where someone is working." },
        {
          lead: "Sensitive information should not be:",
          list: [
            "discussed in inappropriate public settings;",
            "displayed where unauthorised people can see it;",
            "transferred through unapproved personal systems or accounts;",
            "stored in a way that conflicts with company or client requirements.",
          ],
        },
      ],
    },
    {
      id: "meetings",
      title: "Meetings and collaboration",
      blocks: [
        { p: "Remote-first does not mean meeting-heavy." },
        { note: "Use a meeting when a meeting helps. Use a message when a message is enough." },
        {
          lead: "Meetings should:",
          list: [
            "have a clear purpose;",
            "include the right people, and only them;",
            "respect time zones where possible;",
            "end with documented decisions and action points where relevant.",
          ],
        },
      ],
    },
    {
      id: "in-person",
      title: "Occasional in-person work",
      blocks: [
        {
          lead: "Pixel Forge may occasionally organise or request:",
          list: [
            "client meetings;",
            "project workshops;",
            "team meetings;",
            "events;",
            "training;",
            "other reasonable in-person activities.",
          ],
        },
        { p: "Where attendance is required, appropriate notice and arrangements will be communicated in advance." },
      ],
    },
    {
      id: "wellbeing",
      title: "Health and wellbeing",
      blocks: [
        { p: "Remote work should support sustainable working habits." },
        {
          lead: "We encourage:",
          list: [
            "taking reasonable breaks;",
            "keeping clear boundaries between work and the rest of life;",
            "speaking up early when a workload is becoming unmanageable;",
            "no expectation of permanent availability.",
          ],
        },
      ],
    },
    {
      id: "adjustments",
      title: "Accessibility and individual circumstances",
      blocks: [
        { p: "Where practical, Pixel Forge Technologies will consider reasonable adjustments to working arrangements based on role requirements, individual circumstances and applicable law." },
      ],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      blocks: [
        { p: "Remote work arrangements may evolve as the company, our clients, legal requirements and individual roles change. Pixel Forge Technologies may update this policy when necessary. Material changes affecting employees will be communicated appropriately." },
      ],
    },
  ],
};

export const vaccinationPolicy: Policy = {
  path: "/vaccination-policy",
  seoTitle: "Vaccination Policy | Pixel Forge Technologies",
  description: "Pixel Forge Technologies' workplace vaccination policy, including our current no-vaccine-requirement position and health and safety expectations.",
  eyebrow: "Workplace health policy",
  heading: "Health decisions deserve clarity, not guesswork.",
  intro: "Pixel Forge Technologies currently does not require employees to receive a COVID-19 vaccination as a condition of working with the company, except where a specific legal, client, venue or travel requirement applies.",
  pipLine: "Policy checked. Needle jokes declined.",
  updated: PUBLISHED,
  summaryTitle: "At a glance",
  summary: [
    { label: "General vaccination requirement", value: "None" },
    { label: "Applies to", value: "Pixel Forge Technologies workplace arrangements" },
    { label: "Exceptions", value: "Applicable law, travel, venue or client requirements" },
    { label: "Medical advice", value: "Not provided by the company" },
  ],
  sections: [
    {
      id: "current-policy",
      title: "Current policy",
      blocks: [
        { note: "Pixel Forge Technologies currently has no general COVID-19 vaccination requirement for employees." },
        {
          lead: "Vaccination status is not ordinarily a condition of:",
          list: ["employment;", "remote work;", "routine participation in company activities."],
        },
      ],
    },
    {
      id: "personal-decisions",
      title: "Personal health decisions",
      blocks: [
        { p: "Decisions about vaccination are personal health decisions and should be made by individuals, in consultation with qualified healthcare professionals where appropriate." },
        { p: "Pixel Forge Technologies does not provide medical advice." },
      ],
    },
    {
      id: "equal-treatment",
      title: "Equal treatment",
      blocks: [
        { p: "Employees should be treated professionally and respectfully regardless of vaccination status, subject to legitimate legal, health, safety or client requirements." },
      ],
    },
    {
      id: "legal-requirements",
      title: "Legal or government requirements",
      blocks: [
        { p: "If applicable law, government regulation or a competent authority imposes a vaccination, testing, isolation or other health requirement, Pixel Forge Technologies will comply with the applicable obligations." },
      ],
    },
    {
      id: "third-party-locations",
      title: "Client and third-party locations",
      blocks: [
        { p: "Some clients, venues, events, travel providers or third-party workplaces may impose their own health or vaccination requirements." },
        { p: "Where attendance at such a location is required, the relevant requirements will be communicated in advance where reasonably possible." },
        { p: "The company's general no-vaccine-requirement policy does not override lawful requirements imposed by a third party." },
      ],
    },
    {
      id: "travel",
      title: "Travel",
      blocks: [
        {
          lead: "Work-related travel may involve:",
          list: [
            "vaccination documentation;",
            "testing;",
            "health declarations;",
            "quarantine;",
            "other destination-specific requirements.",
          ],
        },
        { p: "Where it does, both the individual and the company must comply with the applicable travel rules." },
      ],
    },
    {
      id: "illness",
      title: "Illness and responsible working",
      blocks: [
        {
          lead: "Team members who are unwell or may be infectious should act responsibly and inform the appropriate person where the illness affects:",
          list: [
            "their ability to work;",
            "attendance at an in-person meeting;",
            "travel;",
            "contact with colleagues or clients.",
          ],
        },
        { p: "Where remote work is possible, arrangements may be adjusted appropriately." },
      ],
    },
    {
      id: "privacy",
      title: "Health information and privacy",
      blocks: [
        { note: "Health and vaccination information is sensitive personal information." },
        { p: "Pixel Forge Technologies will not request, retain or share such information unless there is a legitimate reason to do so and doing so is permitted or required by applicable law. Where such information is held, access to it is limited to the people who need it." },
      ],
    },
    {
      id: "no-harassment",
      title: "No retaliation or harassment",
      blocks: [
        { p: "Harassment, pressure or inappropriate treatment of colleagues because of their vaccination decisions is not acceptable." },
        { p: "This does not prevent legitimate compliance with legal or client requirements." },
      ],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      blocks: [
        { p: "Public-health circumstances and legal requirements can change. Pixel Forge Technologies may update this policy if applicable law, official guidance, client obligations or workplace circumstances materially change." },
      ],
    },
  ],
};

export const policies = [workplacePolicy, vaccinationPolicy] as const;
