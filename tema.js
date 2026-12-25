// Tema: color de acento y modo claro u oscuro. Se carga en <head> para que la app no
// parpadee al abrir. Las paletas son las del sistema de diseño «Estilo de mis apps».
const Tema = (() => {
  // Cada valor es claro/oscuro, en el orden de TOKENS.
  const TOKENS = 'primary on-primary pc on-pc sec on-sec low cont high highest bg ink muted outline ov accent'.split(' ');
  const ACENTOS = {
    morado: ['Morado', '6750a4/d0bcff ffffff/381e72 eaddff/4f378b 21005d/eaddff e8def8/4a4458 1d192b/e8def8 f7f2fa/1d1b20 f3edf7/211f26 ece6f0/2b2930 e6e0e9/36343b fef7ff/141218 1d1b20/e6e0e9 49454f/cac4d0 79747e/938f99 cac4d0/49454f 6750a4/7f67be'],
    azul: ['Azul', '1349f0/b9c3ff ffffff/002388 dde1ff/0034bf 001356/dde1ff dfe1f9/424659 171b2c/dfe1f9 f5f2f7/1b1b1f f0edf1/1f1f23 eae7ec/2a2a2d e4e1e6/353438 fbf8fd/131316 1b1b1f/e4e1e6 45464f/c6c5d0 767680/90909a c6c5d0/45464f 1349f0/4468ff'],
    celeste: ['Celeste', '006495/8fcdff ffffff/00344f cbe6ff/004b71 001e30/cbe6ff d4e4f6/394856 0c1d29/d4e4f6 f3f3f6/1a1c1e edeef1/1e2022 e8e8eb/282a2d e2e2e5/333537 f9f9fc/111416 1a1c1e/e2e2e5 41474d/c1c7ce 72787e/8b9198 c1c7ce/41474d 006495/007eba'],
    turquesa: ['Turquesa', '006b5f/54dbc8 ffffff/003731 74f8e4/005048 00201c/74f8e4 cce8e2/334b47 06201c/cce8e2 f2f4f2/191c1b eceeec/1d201f e6e9e7/272b2a e0e3e1/323534 f7faf8/101413 191c1b/e0e3e1 3f4946/bec9c5 6f7976/899390 bec9c5/3f4946 006b5f/008678'],
    verde: ['Verde', '006e2e/70dd85 ffffff/003915 8cfa9f/005321 002109/8cfa9f d4e8d1/3a4b3a 0f1f11/d4e8d1 f3f4ee/1a1c19 edeee9/1e201d e7e9e3/282b27 e2e3dd/333532 f9faf4/111411 1a1c19/e2e3dd 414941/c1c9be 727970/8b9389 c1c9be/414941 006e2e/0c893d'],
    oliva: ['Oliva', '596400/bed04b ffffff/2d3400 daed64/424b00 191e00/daed64 e2e5c2/46492f 1a1d07/e2e5c2 f6f3eb/1c1c17 f0eee5/20201b ebe8e0/2a2a25 e5e2da/35352f fcf9f1/13140f 1c1c17/e5e2da 47483b/c8c7b7 77786a/919283 c8c7b7/47483b 596400/707e00'],
    ambar: ['Ámbar', '805600/ffba42 ffffff/432c00 ffddaf/614000 281800/ffddaf f9dfbb/55442a 261904/f9dfbb fbf2e9/1f1b16 f6ece4/231f1a f0e7de/2e2924 eae1d9/39342e fff8f3/16130e 1f1b16/eae1d9 4f4539/d2c4b4 817567/9b8f80 d2c4b4/4f4539 805600/a06d00'],
    naranja: ['Naranja', 'a63b00/ffb598 ffffff/591c00 ffdbce/7f2b00 370e00/ffdbce ffdbce/5d4035 2c160d/ffdbce fef1ed/201a18 f8ebe7/251e1c f2e5e1/2f2826 ede0dc/3a3331 fff8f6/181210 201a18/ede0dc 53433e/d8c2ba 85736d/a08d86 d8c2ba/53433e a63b00/cf4c00'],
    rosa: ['Rosa', 'b90064/ffb0c8 ffffff/650034 ffd9e2/8e004b 3e001e/ffd9e2 ffd9e2/5a3f47 2b151c/ffd9e2 fdf1f2/201a1b f7ebec/241e1f f1e5e7/2f282a ebe0e1/3a3334 fff8f8/171213 201a1b/ebe0e1 514347/d5c2c6 837377/9e8c90 d5c2c6/514347 b90064/df237d'],
    malva: ['Malva', '922bb6/efb0ff ffffff/54006e fad7ff/77009a 330044/fad7ff f2dcf3/514254 241727/f2dcf3 faf1f6/1e1b1e f4ecf0/221f22 eee6ea/2c292c e8e0e5/373437 fff7fb/151215 1e1b1e/e8e0e5 4c444c/cfc3cd 7e747d/988e97 cfc3cd/4c444c 922bb6/af49d1'],
    grafito: ['Grafito', '585f6c/c0c7d6 ffffff/2a313d dce2f3/404754 151c27/dce2f3 e3e2e6/46474a 1a1c1f/e3e2e6 f6f3f3/1c1b1c f0eded/201f20 ebe7e8/2a2a2a e5e2e2/353435 fcf8f9/131314 1c1b1c/e5e2e2 474648/c8c6c7 787778/919092 c8c6c7/474648 585f6c/707785'],
  };
  const POR_DEFECTO = 'azul';
  const raiz = document.documentElement;
  const oscuroSistema = matchMedia('(prefers-color-scheme: dark)');

  const acento = () => {
    const a = localStorage.getItem('cocina.acento');
    return Object.hasOwn(ACENTOS, a) ? a : POR_DEFECTO;
  };
  const oscuro = () => (raiz.dataset.modo ? raiz.dataset.modo === 'dark' : oscuroSistema.matches);

  // Tiñe un elemento (toda la app o solo la muestra del diálogo) con un acento.
  function tenir(el, nombre) {
    ACENTOS[nombre][1].split(' ').forEach((par, i) => {
      const [claro, osc] = par.split('/');
      el.style.setProperty('--' + TOKENS[i], `light-dark(#${claro}, #${osc})`);
    });
  }
  const muestra = (nombre) => ACENTOS[nombre][1].split(' ')[0].split('/').map((c) => '#' + c);

  // La barra de estado del móvil lleva el color de fondo de la app.
  function pintarBarra() {
    const par = ACENTOS[acento()][1].split(' ')[TOKENS.indexOf('bg')].split('/');
    document.querySelector('meta[name=theme-color]').content = '#' + par[oscuro() ? 1 : 0];
  }
  function ponerAcento(nombre) {
    localStorage.setItem('cocina.acento', nombre);
    tenir(raiz, nombre); pintarBarra();
  }
  function cambiarModo() {
    raiz.dataset.modo = oscuro() ? 'light' : 'dark';
    localStorage.setItem('cocina.modo', raiz.dataset.modo);
    pintarBarra();
  }

  const modo = localStorage.getItem('cocina.modo');
  if (modo === 'light' || modo === 'dark') raiz.dataset.modo = modo;
  tenir(raiz, acento());
  pintarBarra();
  oscuroSistema.addEventListener('change', pintarBarra);

  return { ACENTOS, acento, tenir, muestra, ponerAcento, cambiarModo };
})();
