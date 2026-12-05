import React, { useEffect, useState } from 'react';
import { APP_PACKAGE_INFO, downloadPackageWithProgress } from '../services/appDownloadEngine';

function formatMB(bytes) {
  if (!bytes) return '0.0';
  return (bytes / (1024 * 1024)).toFixed(1);
}

export default function PlannerDownloadModal({ platform, onClose }) {
  const pkg = platform ? (APP_PACKAGE_INFO[platform] || APP_PACKAGE_INFO.android) : null;
  const isAndroid = platform === 'android';
  const [state, setState] = useState({
    status: 'connecting',
    percent: 5,
    receivedBytes: 0,
    totalBytes: pkg?.approxBytes || 0,
    error: '',
    fallback: false,
  });

  const startDownload = async (targetPlatform) => {
    const info = APP_PACKAGE_INFO[targetPlatform] || APP_PACKAGE_INFO.android;
    setState({
      status: 'connecting',
      percent: 5,
      receivedBytes: 0,
      totalBytes: info.approxBytes,
      error: '',
      fallback: false,
    });
    try {
      const result = await downloadPackageWithProgress(targetPlatform, (progress) => {
        setState((prev) => ({
          ...prev,
          status: progress.status,
          percent: progress.percent,
          receivedBytes: progress.receivedBytes,
          totalBytes: progress.totalBytes,
        }));
      });
      if (result?.fallback) {
        setState((prev) => ({ ...prev, fallback: true }));
      }
    } catch (err) {
      setState((prev) => ({
        ...prev,
        status: 'error',
        error: err?.message || 'Could not download package. Please try again.',
      }));
    }
  };

  useEffect(() => {
    if (!platform) return;
    startDownload(platform);
  }, [platform]);

  if (!platform || !pkg) return null;

  return (
    <div
      className="download-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="download-modal-title"
      onClick={onClose}
    >
      <div className="download-modal" onClick={(e) => e.stopPropagation()}>
        <div className="download-modal-header">
          <div>
            <span className="onboarding-kicker">{pkg.badge}</span>
            <h2 id="download-modal-title">{pkg.name}</h2>
          </div>
          <button type="button" className="secondary" onClick={onClose} aria-label="Close download dialog">
            Close
          </button>
        </div>

        <p className="download-modal-meta">
          {state.status === 'complete'
            ? state.fallback
              ? 'Opened official release page.'
              : `${pkg.filename} (${pkg.sizeFormatted}) saved to your device.`
            : state.status === 'error'
              ? state.error
              : state.status === 'verifying'
                ? 'Preparing installer file…'
                : `Downloading from tymvera.web.app · ${formatMB(state.receivedBytes)} MB / ${formatMB(state.totalBytes)} MB (${state.percent}%)`}
        </p>

        <div className="completion-track" role="progressbar" aria-valuenow={state.percent} aria-valuemin={0} aria-valuemax={100}>
          <span style={{ width: `${state.percent}%` }} />
        </div>

        {state.status === 'complete' ? (
          <div className="download-steps">
            <strong>Next steps</strong>
            <ol>
              {isAndroid ? (
                <>
                  <li>Open your browser <strong>Downloads</strong> or tap the downloaded notification.</li>
                  <li>Tap <strong>{pkg.filename}</strong> and choose <strong>Install</strong>.</li>
                  <li>Open TYMVERA to enable native task notifications.</li>
                </>
              ) : (
                <>
                  <li>Open your <strong>Downloads</strong> folder.</li>
                  <li>Run <strong>{pkg.filename}</strong> to install TYMVERA for Windows.</li>
                  <li>Keep it in your system tray for native Windows task notifications.</li>
                </>
              )}
            </ol>
            <div className="button-row">
              <button type="button" className="secondary" onClick={() => startDownload(platform)}>
                Download again
              </button>
              <button type="button" className="primary compact" onClick={onClose}>
                Done
              </button>
            </div>
          </div>
        ) : state.status === 'error' ? (
          <div className="button-row">
            <button type="button" className="primary compact" onClick={() => startDownload(platform)}>
              Retry download
            </button>
          </div>
        ) : (
          <p className="fine-print">
            Downloading directly from tymvera.web.app. Only the native Android and Windows apps can send task notifications.
          </p>
        )}
      </div>
    </div>
  );
}
