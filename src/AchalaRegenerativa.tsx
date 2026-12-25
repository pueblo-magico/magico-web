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

const AchalaRegenerativa: React.FC = () => {
  usePrivateProposalMeta(TITLE);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#f7f4eb] text-[#304333]">
      <header className="bg-[#213c2d] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4 md:px-10">
          <div className="flex items-center gap-2 text-sm font-medium tracking-widest uppercase">
            <Mountain size={22} aria-hidden="true" />
            Pueblo Mágico
          </div>
          <a href="#formato" className="text-sm text-white/85 underline underline-offset-4">Propuesta en construcción</a>
        </div>
      </header>

      <main id="contenido">
        <section className="relative isolate flex min-h-[580px] items-end overflow-hidden bg-[#253a2b] px-5 pb-14 pt-24 text-white md:min-h-[690px] md:px-10 md:pb-20">
          <img src={HERO_IMAGE} alt="Paisaje serrano de Pueblo Mágico, Los Gigantes" className="absolute inset-0 -z-20 h-full w-full object-cover object-center" loading="eager" />
          <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-t from-[#172a1d]/95 via-[#172a1d]/55 to-[#172a1d]/15" />
          <div className="mx-auto w-full max-w-6xl">
            <p className="mb-5 flex items-center gap-2 text-sm font-medium uppercase tracking-[0.2em] text-[#f0dca9]">
              <MapPin size={16} aria-hidden="true" /> Los Gigantes, Córdoba
            </p>
            <h1 className="serif-title max-w-5xl text-5xl leading-[0.98] md:text-7xl lg:text-[6rem]">Achala Regenerativa</h1>
            <p className="serif-title mt-5 max-w-3xl text-2xl leading-tight text-[#efdfba] md:text-4xl">Un encuentro con la vida que habita la tierra.</p>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/90 md:text-xl">
              Biología, hongos, suelos vivos y huerta regenerativa. Una inmersión en la montaña para comprender la naturaleza desde adentro y aprender con las manos en la tierra.
            </p>
            <a href="#experiencia" className="mt-8 inline-flex items-center gap-3 rounded-full bg-[#edcb8b] px-6 py-3 font-semibold text-[#25352a] hover:bg-[#f5ddb0] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
              Descubrí la propuesta <ArrowDown size={18} aria-hidden="true" />
            </a>
          </div>
        </section>

        <section id="experiencia" className="mx-auto grid max-w-6xl scroll-mt-6 gap-10 px-5 py-16 md:grid-cols-[1.05fr_0.95fr] md:items-center md:gap-14 md:px-10 md:py-24">
          <div>
            <p className="mb-4 text-sm font-semibold uppercase tracking-[0.16em] text-[#84603c]">La experiencia</p>
            <h2 className="serif-title text-4xl leading-tight text-[#294833] md:text-5xl">Volver a mirar la tierra como un organismo vivo.</h2>
            <p className="mt-6 text-lg leading-relaxed text-[#435548]">
              Debajo de nuestros pies existe un entramado de relaciones entre raíces, hongos, microorganismos, agua y materia orgánica. Aprender a reconocerlo transforma nuestra manera de habitar, cultivar y cuidar el territorio.
            </p>
            <p className="mt-4 text-lg leading-relaxed text-[#435548]">
              Achala Regenerativa nace como una propuesta de encuentro entre experiencias de campo, conocimiento científico y prácticas cotidianas de regeneración. Un espacio para explorar, compartir preguntas y descubrir otras formas de vincularnos con la naturaleza.
            </p>
          </div>
          <figure>
            <img src={SOIL_IMAGE} alt="Detalle de una jornada de plantación en Pueblo Mágico" className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm md:aspect-[5/4]" loading="lazy" />
            <figcaption className="mt-3 text-sm text-[#657367]">Regeneración en el territorio de Pueblo Mágico.</figcaption>
          </figure>
        </section>

        <section id="ejes" className="scroll-mt-6 bg-[#e9eddf] px-5 py-16 md:px-10 md:py-24">
          <div className="mx-auto max-w-6xl">
            <h2 className="serif-title text-4xl text-[#294833] md:text-5xl">Ejes de aprendizaje</h2>
            <p className="mt-4 max-w-2xl text-lg text-[#435548]">Estos son los temas iniciales para construir el encuentro junto al equipo facilitador.</p>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 md:gap-6">
              {THEMES.map(({ title, description, tag }) => (
                <article key={title} className="rounded-2xl border border-[#cfd9c4] bg-[#fbfaf5] p-6 md:p-9">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#805e37]">{tag}</p>
                  <h3 className="serif-title mt-3 text-3xl text-[#294833]">{title}</h3>
                  <p className="mt-4 leading-relaxed text-[#435548]">{description}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-24" id="facilitadores">
          <h2 className="serif-title text-4xl text-[#294833] md:text-5xl">Dos miradas, un mismo propósito.</h2>
          <p className="mt-4 max-w-2xl text-lg text-[#435548]">La propuesta busca reunir dos saberes complementarios para conectar la comprensión del territorio con prácticas de cultivo y regeneración.</p>
          <div className="mt-9 grid gap-5 sm:grid-cols-2">
            {FACILITATORS.map(({ title, subtitle, text }, index) => {
              const Icon = index === 0 ? Leaf : Sprout;
              return (
                <article key={title} className="rounded-2xl border border-[#d9d6c7] p-6 md:p-8">
                  <Icon size={28} strokeWidth={1.5} className="mb-5 text-[#47704e]" aria-hidden="true" />
                  <h3 className="serif-title text-3xl text-[#294833]">{title}</h3>
                  <p className="mt-2 text-sm font-medium text-[#805e37]">{subtitle}</p>
                  <p className="mt-4 leading-relaxed text-[#435548]">{text}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="formato" className="scroll-mt-6 bg-[#213c2d] px-5 py-16 text-white md:px-10 md:py-24">
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-8 md:grid-cols-[0.85fr_1.15fr] md:gap-16">
              <div>
                <p className="mb-4 text-sm font-medium uppercase tracking-widest text-[#edcb8b]">Formato tentativo</p>
                <h2 className="serif-title text-4xl leading-tight md:text-5xl">Un encuentro vivencial, de la teoría a la práctica.</h2>
                <p className="mt-5 text-lg leading-relaxed text-white/85">Imaginar una convivencia en la montaña donde alternen las exploraciones, los talleres prácticos, la alimentación consciente y el tiempo para descansar e intercambiar.</p>
              </div>
              <div className="divide-y divide-white/20 border-y border-white/20">
                {FORMAT.map(({ title, text }) => (
                  <article key={title} className="py-6">
                    <h3 className="serif-title text-2xl text-[#f3d9a6]">{title}</h3>
                    <p className="mt-2 text-white/85">{text}</p>
                  </article>
                ))}
              </div>
            </div>
            <div className="mt-12 grid gap-4 rounded-2xl border border-white/20 bg-white/5 p-6 sm:grid-cols-3 md:p-8">
              <div><CalendarDays size={22} className="mb-3 text-[#edcb8b]" aria-hidden="true" /><p className="font-semibold">Fecha y duración</p><p className="mt-1 text-white/75">A definir</p></div>
              <div><Users size={22} className="mb-3 text-[#edcb8b]" aria-hidden="true" /><p className="font-semibold">Cupos y valores</p><p className="mt-1 text-white/75">A definir</p></div>
              <div><MapPin size={22} className="mb-3 text-[#edcb8b]" aria-hidden="true" /><p className="font-semibold">Lugar</p><p className="mt-1 text-white/75">Pueblo Mágico · Los Gigantes</p></div>
            </div>
          </div>
        </section>

        <section id="lugar" className="mx-auto grid max-w-6xl gap-10 px-5 py-16 md:grid-cols-2 md:items-center md:gap-14 md:px-10 md:py-24">
          <figure>
            <img src={NURSERY_IMAGE} alt="Vivero en Pueblo Mágico" className="aspect-[4/3] w-full rounded-2xl object-cover shadow-sm" loading="lazy" />
            <figcaption className="mt-3 text-sm text-[#657367]">Espacios de regeneración del eco-centro.</figcaption>
          </figure>
          <div>
            <p className="mb-4 text-sm font-semibold uppercase tracking-widest text-[#84603c]">El territorio</p>
            <h2 className="serif-title text-4xl leading-tight text-[#294833] md:text-5xl">Pueblo Mágico, un lugar para aprender de la naturaleza.</h2>
            <p className="mt-5 text-lg leading-relaxed text-[#435548]">En el corazón de las Sierras Grandes de Córdoba, el eco-centro reúne proyectos de regeneración, convivencia y experiencias en la montaña. El territorio, sus paisajes y sus ciclos pueden ser parte activa del aprendizaje.</p>
            <p className="mt-4 leading-relaxed text-[#435548]">Las opciones de alojamiento, alimentación y logística se definirán con el formato final del encuentro.</p>
          </div>
        </section>

        <section className="bg-[#f1e8d6] px-5 py-14 text-center md:px-10 md:py-20">
          <div className="mx-auto max-w-3xl">
            <Sprout size={34} strokeWidth={1.5} className="mx-auto mb-5 text-[#47704e]" aria-hidden="true" />
            <h2 className="serif-title text-4xl leading-tight text-[#294833] md:text-5xl">Regenerar empieza por reconocer que somos parte de la vida.</h2>
            <p className="mt-5 text-[#435548]">Esta es una primera propuesta para co-crear la experiencia. Programa, facilitadores, fechas, duración, cupos y valores todavía están en construcción. No hay inscripciones abiertas.</p>
            <a href="#contenido" className="mt-6 inline-block font-medium text-[#294833] underline underline-offset-4">Volver al inicio</a>
          </div>
        </section>
      </main>
      <footer className="bg-[#213c2d] px-5 py-7 text-center text-sm text-white/80">Pueblo Mágico · Eco-centro de montaña · Los Gigantes, Córdoba</footer>
    </div>
  );
};

export default AchalaRegenerativa;
