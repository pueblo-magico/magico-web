import React from 'react';
import { ArrowDown, CalendarDays, Leaf, MapPin, Mountain, Sprout, Users } from 'lucide-react';
import { usePrivateProposalMeta } from './hooks/usePrivateProposalMeta';

const TITLE = 'Achala Regenerativa · Propuesta en construcción | Pueblo Mágico';
const HERO_IMAGE = '/uploads/reforestacion/montana-hero.webp';
const SOIL_IMAGE = '/uploads/reforestacion/plantacion-detalle.jpeg';
const NURSERY_IMAGE = '/uploads/reforestacion/vivero-domo.webp';

const THEMES = [
  {
    title: 'Biología del suelo',
    description: 'Comprender el suelo como un ecosistema vivo: microorganismos, materia orgánica, biodiversidad y las relaciones que sostienen la fertilidad.',
    tag: 'Observar y comprender',
  },
  {
    title: 'El universo fungi',
    description: 'Explorar el rol de los hongos y el micelio en los ecosistemas, sus vínculos con las plantas y una introducción al mundo de los hongos de interés medicinal.',
    tag: 'Explorar la red de la vida',
  },
  {
    title: 'Sustratos y compostaje',
    description: 'Conocer los materiales, la materia orgánica y los procesos de descomposición que pueden contribuir a crear condiciones favorables para cultivar.',
    tag: 'Experimentar con las manos',
  },
  {
    title: 'Huerta regenerativa',
    description: 'Pensar la huerta desde los ciclos naturales, el cuidado del agua, las asociaciones vegetales y la construcción de un suelo cada vez más vivo.',
    tag: 'Llevarlo a la práctica',
  },
];

const FACILITATORS = [
  {
    title: 'Biología y regeneración',
    subtitle: 'Biólogo · Nombre a confirmar',
    text: 'Una mirada científica y situada sobre la biodiversidad, la vida del suelo, los ciclos de la materia y su relación con el territorio serrano.',
  },
  {
    title: 'Hongos y cultivo',
    subtitle: 'Facilitador/a de hongos medicinales · Nombre a confirmar',
    text: 'Una mirada al reino fungi, el micelio, la diversidad de hongos y su relación con los sustratos y los procesos de regeneración.',
  },
];

const FORMAT = [
  { title: 'Reconocer el territorio', text: 'Bienvenida, lectura del paisaje y acercamiento al suelo como ecosistema.' },
  { title: 'Aprender haciendo', text: 'Exploraciones y talleres de biología, hongos, sustratos, compostaje y huerta.' },
  { title: 'Integrar lo aprendido', text: 'Intercambio colectivo, preguntas y herramientas para llevar a nuestros propios espacios.' },
];

const Rings = ({className = ''}: {className?: string}) => <svg viewBox="0 0 320 320" fill="none" className={className} aria-hidden="true">{[38,60,82,104,126,148].map(r => <circle key={r} cx="160" cy="160" r={r} stroke="currentColor" strokeWidth="1" opacity={0.7-r/400}/>)}<path d="M160 160Q80 70 32 105M160 160Q250 90 290 110M160 160Q90 240 42 230M160 160Q240 240 280 225" stroke="currentColor"/></svg>;

const AchalaRegenerativa: React.FC = () => {
  usePrivateProposalMeta(TITLE);
  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f7eedb] text-[#263b29]">
      <main id="contenido">
        <section className="relative isolate flex min-h-[88svh] items-center justify-center overflow-hidden bg-[#172e24] px-5 py-24 text-center text-white">
          <img src={HERO_IMAGE} alt="Paisaje serrano de Pueblo Mágico" className="absolute inset-0 -z-20 h-full w-full object-cover" loading="eager"/>
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-[#122b20]/70 via-[#122b20]/40 to-[#122b20]/95"/>
          <Rings className="pointer-events-none absolute left-1/2 top-1/2 -z-10 w-[min(90vw,620px)] -translate-x-1/2 -translate-y-1/2 text-[#e6bc68]/50"/>
          <div className="max-w-5xl">
            <p className="mb-8 text-xs font-bold uppercase tracking-[0.35em] text-[#f7d28b]">Pueblo Mágico · Los Gigantes, Córdoba</p>
            <p className="mb-4 text-xs uppercase tracking-[0.25em] text-white/90">Una experiencia en construcción</p>
            <h1 className="serif-title text-[clamp(3.3rem,10vw,9rem)] leading-[0.85]">Achala<br/><span className="italic text-[#f7d28b]">Regenerativa</span></h1>
            <p className="serif-title mx-auto mt-8 max-w-2xl text-2xl md:text-4xl">Un encuentro con la vida que habita la tierra.</p>
            <p className="mx-auto mt-5 max-w-xl text-sm leading-relaxed text-white/85 md:text-lg">Biología · Hongos · Suelos vivos · Huerta regenerativa</p>
            <a href="#experiencia" className="mt-9 inline-flex items-center gap-3 rounded-full bg-[#e5b35c] px-8 py-4 text-xs font-bold uppercase tracking-widest text-[#203b29] transition hover:bg-[#f7d28b]">Descubrí la propuesta <ArrowDown size={17}/></a>
          </div>
        </section>
        <nav aria-label="Secciones de la propuesta" className="sticky top-0 z-20 flex gap-7 overflow-x-auto whitespace-nowrap bg-[#203b29] px-6 py-4 text-xs font-bold uppercase tracking-wider text-[#f7eedb] md:justify-center">
          {[['experiencia','Experiencia'],['ejes','Ejes'],['facilitadores','Facilitadores'],['formato','Formato'],['lugar','El lugar']].map(([id,label])=><a key={id} href={'#'+id} className="hover:text-[#f7d28b]">{label}</a>)}
        </nav>
        <section id="experiencia" className="relative mx-auto grid max-w-7xl scroll-mt-20 items-center gap-10 px-6 py-20 md:grid-cols-2 md:px-12 md:py-28">
          <div><p className="mb-5 text-xs font-bold uppercase tracking-[0.3em] text-[#9c4c28]">01 / La experiencia</p><h2 className="serif-title text-5xl leading-[1.02] md:text-7xl">La tierra está <em className="text-[#a65a35]">viva.</em></h2><p className="mt-7 text-lg leading-relaxed">Debajo de nuestros pies existe un entramado de relaciones entre raíces, hongos, microorganismos, agua y materia orgánica. Aprender a reconocerlo transforma nuestra manera de habitar, cultivar y cuidar el territorio.</p><p className="mt-4 leading-relaxed">Un encuentro entre conocimiento científico, experiencias de campo y prácticas cotidianas de regeneración.</p></div>
          <figure className="relative"><img src={SOIL_IMAGE} alt="Jornada de plantación en Pueblo Mágico" className="aspect-[4/5] max-h-[600px] w-full rounded-t-[45%] rounded-b-[2rem] object-cover" loading="lazy"/><Rings className="pointer-events-none absolute -bottom-10 -right-8 w-40 text-[#a65a35]"/><figcaption className="mt-4 text-xs uppercase tracking-widest">Regeneración en el territorio</figcaption></figure>
        </section>
        <section id="ejes" className="relative scroll-mt-20 overflow-hidden bg-[#203b29] px-6 py-20 text-[#f7eedb] md:px-12 md:py-28">
          <Rings className="pointer-events-none absolute -right-28 -top-32 w-96 text-[#e5b35c]/30"/>
          <div className="relative mx-auto max-w-6xl"><p className="text-xs font-bold uppercase tracking-[0.3em] text-[#f7d28b]">02 / Aprender haciendo</p><h2 className="serif-title mt-5 text-5xl md:text-7xl">Cuatro caminos.<br/><em className="text-[#e5b35c]">Una misma tierra.</em></h2>
          <div className="mt-12 grid gap-4 sm:grid-cols-2">{THEMES.map(({title,description,tag},i)=><article key={title} className="relative isolate min-h-[280px] overflow-hidden rounded-[2rem] p-8 md:p-10" style={{backgroundColor:['#39563b','#65422f','#87632e','#365a50'][i]}}><Rings className="pointer-events-none absolute -right-16 -top-20 -z-10 w-64 text-white/25"/><span className="serif-title text-5xl text-[#f7d28b]">0{i+1}</span><p className="mt-5 text-[10px] font-bold uppercase tracking-[0.2em] text-[#f7d28b]">{tag}</p><h3 className="serif-title mt-2 text-4xl">{title}</h3><p className="mt-4 max-w-md leading-relaxed text-white/90">{description}</p></article>)}</div></div>
        </section>
        <section id="facilitadores" className="mx-auto max-w-6xl scroll-mt-20 px-6 py-20 md:py-28"><p className="text-xs font-bold uppercase tracking-[0.3em] text-[#9c4c28]">03 / Quienes acompañan</p><h2 className="serif-title mt-5 text-5xl md:text-7xl">Dos miradas, <em className="text-[#a65a35]">un propósito.</em></h2><div className="mt-10 grid gap-6 sm:grid-cols-2">{FACILITATORS.map(({title,subtitle,text},i)=>{const Icon=i===0?Leaf:Sprout;return <article key={title} className="relative overflow-hidden rounded-[2rem] bg-[#e6d8b9] p-8 md:p-10"><div className="relative mb-8 flex aspect-[16/9] items-center justify-center overflow-hidden rounded-[1.5rem] bg-[#203b29] text-[#e5b35c]"><Rings className="absolute h-full w-full opacity-60"/><Icon size={65} strokeWidth={1.2}/></div><p className="text-xs font-bold uppercase tracking-wider text-[#874423]">{subtitle}</p><h3 className="serif-title mt-3 text-4xl">{title}</h3><p className="mt-4 leading-relaxed">{text}</p></article>})}</div></section>
        <section id="formato" className="scroll-mt-20 bg-[#a65a35] px-6 py-20 text-[#fff7e6] md:py-28"><div className="mx-auto grid max-w-6xl gap-12 md:grid-cols-2"><div><p className="text-xs font-bold uppercase tracking-[0.3em]">04 / Formato tentativo</p><h2 className="serif-title mt-5 text-5xl md:text-7xl">De la teoría<br/><em>a la práctica.</em></h2><p className="mt-6 text-lg leading-relaxed">Una convivencia en la montaña: exploraciones, talleres, alimentación consciente y tiempo para descansar e intercambiar.</p></div><div className="divide-y divide-white/30 border-y border-white/30">{FORMAT.map(({title,text},i)=><article key={title} className="flex gap-5 py-7"><span className="serif-title text-4xl text-[#f7d28b]">0{i+1}</span><div><h3 className="serif-title text-3xl">{title}</h3><p className="mt-2">{text}</p></div></article>)}</div></div></section>
        <section id="lugar" className="relative isolate flex min-h-[650px] scroll-mt-20 items-end overflow-hidden bg-[#203b29] px-6 py-16 text-white md:px-12 md:py-24"><img src={NURSERY_IMAGE} alt="Vivero de Pueblo Mágico" loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover"/><div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#142b20] via-[#142b20]/70 to-transparent"/><div className="mx-auto w-full max-w-6xl"><p className="text-xs font-bold uppercase tracking-[0.3em] text-[#f7d28b]">05 / El territorio</p><h2 className="serif-title mt-4 max-w-3xl text-5xl md:text-7xl">La montaña como aula.</h2><p className="mt-5 max-w-xl text-lg leading-relaxed">Pueblo Mágico, en el corazón de las Sierras Grandes de Córdoba. Un territorio donde los paisajes y sus ciclos son parte activa del aprendizaje.</p></div></section>
        <section className="relative overflow-hidden bg-[#f7eedb] px-6 py-20 text-center md:py-28"><Rings className="pointer-events-none absolute -left-24 -bottom-24 w-80 text-[#a65a35]/30"/><div className="relative mx-auto max-w-4xl"><Sprout className="mx-auto mb-6 text-[#a65a35]" size={44} strokeWidth={1.3}/><h2 className="serif-title text-4xl md:text-6xl">Regenerar empieza por reconocer que somos parte de la vida.</h2><div className="mx-auto mt-10 grid max-w-3xl gap-5 border-y border-[#203b29]/20 py-7 sm:grid-cols-3">{[[CalendarDays,'Fecha y duración','A definir'],[Users,'Cupos y valores','A definir'],[MapPin,'Lugar','Los Gigantes, Córdoba']].map(([I,t,v])=>{const Icon=I as typeof CalendarDays;return <div key={String(t)}><Icon className="mx-auto mb-2 text-[#a65a35]" size={24}/><p className="font-bold">{String(t)}</p><p className="mt-1">{String(v)}</p></div>})}</div><p className="mt-7 text-sm">Propuesta en construcción. Alojamiento, alimentación y logística a definir. No hay inscripciones abiertas.</p></div></section>
      </main><footer className="bg-[#203b29] px-6 py-8 text-center text-xs uppercase tracking-widest text-[#f7eedb]"><Mountain className="mx-auto mb-3" size={25}/>Pueblo Mágico · Eco-centro de montaña</footer>
    </div>
  );
};
export default AchalaRegenerativa;
