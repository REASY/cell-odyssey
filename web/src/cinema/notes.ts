import type { Chapter } from './live';

interface Evidence {
  pdb: string[];
  structure: string;
  motion: string;
  paper: string;
  url: string;
}

const sources: Record<Chapter, Evidence> = {
  transport: {
    pdb: ['9GO5', '2F6H', '1N2D', '7PLV', '7PM9'],
    structure:
      'The actin track, cargo-binding domain and light-chain motif use yeast structures. The head uses vertebrate myosin Va as a stand-in for yeast Myo2. The lever repeats a two-IQ fragment.',
    motion:
      'Motor ATP use controls the stride. The number of busy motors changes the light on the cargo. The converter and light chain interpolate between fits to rigor and strong-ADP structures. The stride and attachment geometry are illustrative.',
    paper: 'Timeline of secretion in budding yeast · 2022',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9671497/',
  },
  synthesis: {
    pdb: ['7TK6', '7TK2'],
    structure:
      'Follow the protons across the inner mitochondrial membrane. The cyan markers travel with the ten rotor sites between two offset half-channels. The shaft drives changes at three catalytic sites.',
    motion:
      'Net ATP synthase production drives rotation. The mitochondrial voltage controls the glow. Two yeast structures inform the shaft and catalytic domain movements. The full rotation and proton paths are illustrative. Blue paired heads mark four-tail cardiolipin.',
    paper: 'ATP synthase under strain · 2022',
    url: 'https://www.nature.com/articles/s41467-022-29893-2',
  },
  translation: {
    pdb: ['8YLR', '8YLD'],
    structure:
      'The two ribosomal subunits enclose the messenger RNA and the transfer RNAs that read it. Look for the growing peptide emerging through the large subunit.',
    motion:
      'Translation ATP sets the pace. The small subunit and two tRNAs interpolate between yeast states S4a and S6. The cut, reset between codons, messenger RNA and peptide are illustrative. Elongation factors are omitted.',
    paper: 'Eukaryotic ribosome dynamics in situ · 2024',
    url: 'https://www.nature.com/articles/s41594-024-01454-9',
  },
  replication: {
    pdb: ['8KG6'],
    structure:
      'The six Mcm proteins form the central motor of the yeast CMG helicase. Cdc45 and GINS sit to one side. Follow the two templates at the fork. Only the leading-strand template passes through the ring.',
    motion:
      'The model’s copied DNA fraction advances the fork until replication finishes. The DNA paths and motor movements are illustrations. Other replisome proteins, including polymerases, are omitted.',
    paper: 'CMG at the replication fork · 2023',
    url: 'https://www.nature.com/articles/s41467-023-41506-0',
  },
  pump: {
    pdb: ['7VH6'],
    structure:
      'Viewed edge-on, the yeast Pma1 hexamer straddles the plasma membrane. Orbit above it to see all six pumps. Cyan lights trace outward transport in individual subunits, around the central lipid patch.',
    motion:
      'Pma1 ATP use sets the pace. The hinge movements and staggered flashes illustrate proton transfer through the pump. The deposited structure captures one active state. Gold marks sterols. The contacting lipids are more constrained than their neighbours.',
    paper: 'Activation of hexameric Pma1 · 2021',
    url: 'https://www.nature.com/articles/s41467-021-26782-y',
  },
  proteasome: {
    pdb: ['6J2C'],
    structure:
      'This cutaway of a yeast 26S proteasome exposes the path from the regulatory cap through its six ATPases and into the 20S core. Short fragments appear inside the catalytic chamber.',
    motion:
      'Bulk protein turnover sets the pace. The model does not isolate proteasome activity. The substrate, cuts and motor strokes are illustrative. Ubiquitin removal and peptide exit are omitted.',
    paper: 'Yeast 26S proteasome conformations · 2019',
    url: 'https://doi.org/10.1016/j.molcel.2019.01.018',
  },
  fusion: {
    pdb: ['3B5N'],
    structure:
      'A yeast SNARE crystal structure supplies the four helices in each bundle. The opening motion is illustrative. Vesicle Snc and membrane Sso supply one each. Sec9 supplies two. As a pore opens, the vesicle lumen connects to the space beneath the yeast cell wall.',
    motion:
      'Cumulative fused cargo sets the pace. The pore shape, bundle count and timing are illustrative. Tethering by the exocyst, the cell wall and subsequent membrane recycling are outside the view.',
    paper: 'Exocyst and yeast SNARE assembly · 2024',
    url: 'https://www.nature.com/articles/s41594-024-01388-2',
  },
};

export function sceneNotes() {
  const dialog = document.querySelector<HTMLDialogElement>('#scene-notes')!;
  const open = document.querySelector<HTMLButtonElement>('#notes')!;
  const links = dialog.querySelector('.sources')!;
  function source(title: string, url: string) {
    const link = document.createElement('a');
    link.href = url;
    link.textContent = title + ' ↗';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    links.append(link);
  }
  return {
    dialog,
    open,
    show(chapter: Chapter, title: string) {
      const evidence = sources[chapter];
      dialog.querySelector('h2')!.textContent = title;
      dialog.querySelector('#structure-note')!.textContent = evidence.structure;
      dialog.querySelector('#motion-note')!.textContent = evidence.motion;
      links.replaceChildren();
      for (const id of evidence.pdb) {
        const proxy = id === '7PLV' || id === '7PM9';
        source(
          (proxy ? 'Vertebrate motor proxy' : 'Yeast structure') + ' · PDB ' + id,
          'https://www.rcsb.org/structure/' + id,
        );
      }
      source(evidence.paper, evidence.url);
      if (chapter === 'synthesis')
        source(
          'Yeast proton half-channels · 2018',
          'https://pmc.ncbi.nlm.nih.gov/articles/PMC5948177/',
        );
      if (chapter === 'transport')
        source('Myosin V motor states · 2021', 'https://doi.org/10.7554/eLife.73724');
      if (chapter === 'proteasome')
        source(
          'Substrate engagement by the motor · 2026',
          'https://www.nature.com/articles/s41467-026-70426-y',
        );
    },
  };
}
