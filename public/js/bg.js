// ============================================================
// LabDrop — Background Decorative Items Generator
// Uses Mitchell's Best-Candidate Algorithm for optimal,
// non-overlapping, beautifully scattered distribution.
// ============================================================

function distributeBackgroundDecorations(force) {
  const container = document.querySelector('.decorations');
  if (force !== true && container && container.classList.contains('decorations--ready')) {
    return;
  }
  const items = document.querySelectorAll('.dec-item');
  if (!items.length) return;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const marginX = Math.max(30, width * 0.06);
  const marginY = Math.max(30, height * 0.06);

  const points = [];
  const numCandidates = 120; // High number of candidates ensures optimal non-overlapping spacing

  items.forEach((item) => {
    let bestPoint = null;
    let maxMinDist = -1;

    // Generate multiple random candidate points
    for (let i = 0; i < numCandidates; i++) {
      const candidate = {
        x: marginX + Math.random() * (width - 2 * marginX),
        y: marginY + Math.random() * (height - 2 * marginY)
      };

      // Find the distance to the closest existing point
      let minDist = Infinity;
      for (const p of points) {
        const dx = candidate.x - p.x;
        const dy = candidate.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist < minDist) {
          minDist = dist;
        }
      }

      // If this is the first point, any distance is fine
      if (points.length === 0) {
        bestPoint = candidate;
        break;
      }

      // Pick the candidate that is furthest away from its closest neighbor
      if (minDist > maxMinDist) {
        maxMinDist = minDist;
        bestPoint = candidate;
      }
    }

    points.push(bestPoint);

    // Random rotation for a scattered drafting table look
    const rot = Math.floor(Math.random() * 360);

    // Apply inline styles for exact non-overlapping placement
    item.style.position = 'absolute';
    item.style.left = `${(bestPoint.x / width) * 100}%`;
    item.style.top = `${(bestPoint.y / height) * 100}%`;
    item.style.bottom = 'auto';
    item.style.right = 'auto';
    item.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
  });

  if (container) {
    container.classList.add('decorations--ready');
  }
}

window.distributeBackgroundDecorations = distributeBackgroundDecorations;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', distributeBackgroundDecorations);
} else {
  distributeBackgroundDecorations();
}

let bgResizeTimeout = null;
window.addEventListener('resize', () => {
  clearTimeout(bgResizeTimeout);
  bgResizeTimeout = setTimeout(() => distributeBackgroundDecorations(true), 250);
});

// Header login state for non-home pages lives in /js/site-header.js
