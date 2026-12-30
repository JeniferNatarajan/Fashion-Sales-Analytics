import { useEffect, useRef } from 'react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { CHART_FONT } from '../lib/format.js';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  BarController,
  BarElement,
  DoughnutController,
  ArcElement,
  Tooltip,
  Legend,
  Filler,
);

Chart.defaults.font.family = CHART_FONT;
Chart.defaults.font.size = 12;
Chart.defaults.color = '#7a7499';
Chart.defaults.borderColor = '#efecf8';
Chart.defaults.maintainAspectRatio = false;
Chart.defaults.animation = { duration: 650, easing: 'easeOutQuart' };

Chart.defaults.plugins.legend.display = false;
Chart.defaults.plugins.tooltip.backgroundColor = 'rgba(33, 27, 63, 0.94)';
Chart.defaults.plugins.tooltip.titleColor = '#ffffff';
Chart.defaults.plugins.tooltip.titleFont = { weight: '700', size: 12 };
Chart.defaults.plugins.tooltip.bodyColor = '#ece9fb';
Chart.defaults.plugins.tooltip.bodyFont = { size: 12 };
Chart.defaults.plugins.tooltip.padding = 12;
Chart.defaults.plugins.tooltip.cornerRadius = 10;
Chart.defaults.plugins.tooltip.boxPadding = 4;
Chart.defaults.plugins.tooltip.usePointStyle = true;

/** Draws a title + value in the middle of a doughnut chart. */
const centerTextPlugin = {
  id: 'centerText',
  afterDraw(chart, _args, options) {
    if (!options || !options.value) return;
    const { ctx, chartArea } = chart;
    if (!chartArea) return;
    const centerX = (chartArea.left + chartArea.right) / 2;
    const centerY = (chartArea.top + chartArea.bottom) / 2;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#8b85a8';
    ctx.font = `600 11px ${CHART_FONT}`;
    ctx.fillText(options.label || '', centerX, centerY - 13);
    ctx.fillStyle = '#211b3f';
    ctx.font = `800 19px ${CHART_FONT}`;
    ctx.fillText(options.value, centerX, centerY + 10);
    ctx.restore();
  },
};

/** Shades the confidence band on the forecast chart. */
const forecastBandPlugin = {
  id: 'forecastBand',
  beforeDatasetsDraw(chart, _args, options) {
    if (!options || !Array.isArray(options.low) || !Array.isArray(options.high)) return;
    const { ctx, chartArea, scales } = chart;
    const xScale = scales.x;
    const yScale = scales.y;
    if (!chartArea || !xScale || !yScale) return;

    const indices = [];
    options.low.forEach((value, index) => {
      const high = options.high[index];
      if (value !== null && value !== undefined && high !== null && high !== undefined) {
        indices.push(index);
      }
    });
    if (indices.length === 0) return;

    const lowPoints = indices.map((index) => ({
      x: xScale.getPixelForValue(index),
      y: yScale.getPixelForValue(options.low[index]),
    }));
    const highPoints = indices.map((index) => ({
      x: xScale.getPixelForValue(index),
      y: yScale.getPixelForValue(options.high[index]),
    }));

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(lowPoints[0].x, lowPoints[0].y);
    lowPoints.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    highPoints
      .slice()
      .reverse()
      .forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.fillStyle = options.fillColor || 'rgba(124, 58, 237, 0.13)';
    ctx.fill();
    ctx.restore();
  },
};

Chart.register(centerTextPlugin, forecastBandPlugin);

/**
 * Thin React wrapper around Chart.js. The chart is recreated whenever the
 * memoised `data` / `options` objects change and destroyed on unmount.
 */
export default function ChartCanvas({ type, data, options, height = 300, ariaLabel }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (!canvasRef.current) return undefined;
    const chart = new Chart(canvasRef.current, { type, data, options });
    return () => chart.destroy();
  }, [type, data, options]);

  return (
    <div className="chart-canvas" style={{ height }}>
      <canvas ref={canvasRef} role="img" aria-label={ariaLabel || `${type} chart`} />
    </div>
  );
}
