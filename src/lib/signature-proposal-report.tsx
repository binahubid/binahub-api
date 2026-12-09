import React from 'react';
import { Document, Link, Text, View } from '@react-pdf/renderer';
import type { AssessmentData } from '@/lib/validations';
import type { ProposalResult } from '@/lib/pdf-service';
import { publicSolutionProposal } from './proposal-copy';
import { Slide, SlideItems, slideDate, slideStyles as s } from './pdf-slide';

export function SignatureProposalReport({ formData, proposal: storedProposal, locale = 'id', issuedAt }: {
  formData: AssessmentData; proposal: ProposalResult; locale?: 'id' | 'en'; issuedAt: string; identity?: string;
}) {
  const proposal = publicSolutionProposal(storedProposal, locale);
  const en = locale === 'en';
  const lang = en ? 'en-US' : 'id-ID';
  const pending = en ? 'To be confirmed together.' : 'Dikonfirmasi bersama.';
  const company = formData.company || (en ? 'Your organization' : 'Organisasi Anda');
  const program = proposal.proposedProgram || 'BinaHub Signature Solutions';
  const objectives = proposal.learningObjectives ?? [];
  const scope = proposal.scope ?? [];
  const outputs = proposal.deliverables ?? [];
  const nextStep = proposal.nextStep || (en ? 'Discuss the proposed scope and schedule with BinaHub.' : 'Bahas cakupan program dan jadwal bersama BinaHub.');
  const simulation = proposal.isSimulation ? (en ? 'Simulation for review' : 'Simulasi untuk peninjauan') : undefined;
  const solutions = (proposal.selectedSolutions ?? []).map(program => ({
    code: program.code,
    name: (en ? program.nameEn : undefined) || program.name,
    focus: [(en ? program.focusEn : undefined) || program.focus, ...(program.benefits ?? [])].filter(Boolean),
  }));

  const title = en ? 'Indicative Proposal' : 'Proposal Indikatif';
  const booking = proposal.consultationUrl ?? 'mailto:admin@binahub.id';
  const needs = [
    [en ? 'Context' : 'Konteks', proposal.opening],
    [en ? 'Challenge' : 'Tantangan', formData.challenge],
    [en ? 'Reported impact' : 'Dampak yang dilaporkan', formData.businessConsequence],
    [en ? 'Expected result' : 'Hasil yang diharapkan', formData.target],
  ];

  return <Document title={`${title} - ${company}`} author="BinaHub">
    <Slide background="indicative" cover>
      <Text style={[s.coverTitle, { marginTop: 43 }]}>{title}</Text>
      <View style={[s.card, { marginTop: 115, width: 440, backgroundColor: '#eff6fd' }]}>
        <Text style={s.label}>{company}</Text>
        <Text>{[formData.name, slideDate(issuedAt, lang), simulation].filter(Boolean).join(' · ')}</Text>
      </View>
    </Slide>
    <Slide title={en ? 'Development Needs' : 'Kebutuhan Pengembangan'}>
      {needs.map(([label, value]) => <View style={[s.row, s.rule]} key={label}>
        <Text style={[s.label, { width: 185 }]}>{label}</Text>
        <Text style={s.column}>{value || pending}</Text>
      </View>)}
    </Slide>
    <Slide title={en ? 'Proposed Solutions' : 'Solusi yang Diusulkan'}>
      <View style={s.row}>
        <View style={s.column}>
          <Text style={s.label}>{program}</Text>
          {solutions.map(({ code, name, focus }, index) => <View style={s.rule} key={index}>
            {code && <Text style={s.note}>{code}</Text>}<Text style={{ fontWeight: 700, marginBottom: 4 }}>{name}</Text><SlideItems items={focus} />
          </View>)}
        </View>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{en ? 'Learning objectives' : 'Tujuan pembelajaran'}</Text>
          {objectives.length ? <SlideItems items={objectives} /> : <Text>{pending}</Text>}
          {proposal.timeline && <Text style={s.note}>{proposal.timeline}</Text>}
        </View>
      </View>
    </Slide>
    <Slide title={en ? 'Delivery Overview' : 'Gambaran Pelaksanaan'}>
      <View style={s.row}>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{en ? 'Preparation' : 'Persiapan'}</Text>
          <Text>{en ? 'Align the audience, timing and scope with the client.' : 'Selaraskan peserta, jadwal, dan cakupan bersama klien.'}</Text>
          {formData.location && <Text style={s.note}>{formData.location}</Text>}
        </View>
        <View style={[s.column, s.card, { backgroundColor: '#c8ddf1' }]}>
          <Text style={s.label}>{en ? 'Workshop' : 'Lokakarya'}</Text>
          {scope.length ? <SlideItems items={scope} /> : <Text>{pending}</Text>}
        </View>
        <View style={[s.column, s.card]}>
          <Text style={s.label}>{en ? 'Application' : 'Penerapan'}</Text>
          {outputs.length ? <SlideItems items={outputs} /> : <Text>{pending}</Text>}
        </View>
      </View>
    </Slide>
    <Slide title={en ? 'Discuss with BinaHub' : 'Konsultasi Proposal'} background="consultation">
      <View style={{ width: 460 }}>
        <Text style={s.label}>{en ? 'Consultation agenda' : 'Diskusi dengan BinaHub'}</Text><Text style={s.paragraph}>{nextStep}</Text>
        <SlideItems items={en ? ['Development objectives', 'Delivery scope', 'Measures of success'] : ['Sasaran pengembangan', 'Cakupan program', 'Ukuran keberhasilan']} />
        <Link style={s.button} src={booking}>{en ? 'Discuss the Proposal' : 'Bahas Proposal dengan Konsultan'}</Link>
        <Text style={s.note}>{en ? 'Indicative scope. Delivery details are subject to confirmation.' : 'Cakupan bersifat indikatif. Rincian pelaksanaan dikonfirmasi bersama.'}</Text>
      </View>
    </Slide>
  </Document>;
}
