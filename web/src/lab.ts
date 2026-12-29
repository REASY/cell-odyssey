import { mount } from './mount';

const diffusion = location.hash.split('?')[0] === '#diffusion';
mount(document.querySelector<HTMLTemplateElement>(diffusion ? '#view-diffusion' : '#view-lab')!);
if (diffusion) void import('./diffusion');
else void import('./main');
