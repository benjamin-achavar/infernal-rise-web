import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './PixelRenderer.js';

/**
 * Fondo parallax nítido específico por bioma sin gradientes borrosos sobre pixel art.
 */
export class ParallaxBackdrop {
  draw(ctx, assetLoader, biomeId, camX, camY) {
    const env = assetLoader.env || {};
    let layers = (env.abyssBg && env.abyssBg.length) ? env.abyssBg : (env.cavesBg || []);
    let skyTop = '#160407';
    let skyBottom = '#36090c';
    let glaze = 'rgba(26, 5, 8, 0.32)';

    if (biomeId === 'sanctuary') {
      layers = env.castleBg ? [env.castleBg, ...(env.cavesBg || []).slice(0, 2)] : (env.cavesBg || []);
      skyTop = '#0b0716';
      skyBottom = '#1d1130';
      glaze = 'rgba(14, 8, 28, 0.34)';
    } else if (biomeId === 'necropolis') {
      layers = env.cavesBg || [];
      skyTop = '#061317';
      skyBottom = '#102b30';
      glaze = 'rgba(6, 20, 24, 0.34)';
    } else if (biomeId === 'citadel') {
      layers = env.castleBg ? [env.castleBg, ...(env.cavesBg || []).slice(0, 2)] : (env.cavesBg || []);
      skyTop = '#0c081a';
      skyBottom = '#21163b';
      glaze = 'rgba(14, 9, 28, 0.36)';
    } else if (biomeId === 'summit') {
      layers = (env.surfaceBg && env.surfaceBg.length) ? env.surfaceBg : (env.castleBg ? [env.castleBg] : []);
      skyTop = '#0b1a33';
      skyBottom = '#24486e';
      glaze = 'rgba(10, 20, 42, 0.28)';
    } else if (biomeId === 'eclipse') {
      layers = (env.surfaceBg && env.surfaceBg.length) ? env.surfaceBg : (env.castleBg ? [env.castleBg] : []);
      skyTop = '#19050b';
      skyBottom = '#451a08';
      glaze = 'rgba(28, 8, 10, 0.34)';
    }

    const sky = ctx.createLinearGradient(0, 0, 0, LOGICAL_HEIGHT);
    sky.addColorStop(0, skyTop);
    sky.addColorStop(1, skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);

    if (biomeId === 'eclipse') {
      const sunX = Math.round(LOGICAL_WIDTH * 0.72 - ((camX * 0.03) % 60));
      const sunY = 74;
      ctx.save();
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#09040a';
      ctx.beginPath();
      ctx.arc(sunX, sunY, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (let i = 0; i < layers.length; i++) {
      const img = layers[i];
      if (!img) continue;
      const iw = img.naturalWidth || img.width || 426;
      const ih = img.naturalHeight || img.height || 384;
      const factor = 0.06 + i * 0.065;
      const drawW = iw >= LOGICAL_WIDTH ? iw : LOGICAL_WIDTH;
      const drawH = Math.min(LOGICAL_HEIGHT, ih);

      let ox = -Math.round((camX * factor) % drawW);
      if (ox > 0) ox -= drawW;
      const oy = Math.max(0, LOGICAL_HEIGHT - drawH) + Math.round((camY * factor * 0.12) % 24) - 12;

      for (let x = ox; x < LOGICAL_WIDTH; x += drawW) {
        ctx.drawImage(img, Math.round(x), Math.round(oy), drawW, drawH);
      }
    }

    // Veladura atmosférica para asegurar lectura inmediata de plataformas y enemigos
    ctx.fillStyle = glaze;
    ctx.fillRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
  }
}
