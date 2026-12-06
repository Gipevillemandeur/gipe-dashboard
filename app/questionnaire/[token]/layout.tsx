import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Questionnaire des parents – GIPE Villemandeur',
  description: 'Préparation des conseils de classe',
  robots: { index: false, follow: false },
};

export default function QuestionnaireLayout({ children }: { children: React.ReactNode }) {
  return children;
}
