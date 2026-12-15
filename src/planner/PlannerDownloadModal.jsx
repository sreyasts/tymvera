import React, { useEffect, useState } from 'react';
import { APP_PACKAGE_INFO, downloadPackageWithProgress } from '../services/appDownloadEngine';
import { detectInAppBrowser } from './native';

function formatMB(bytes) {
  if (!bytes) return '0.0';
  return (bytes / (1024 * 1024)).toFixed(1);
}

export default function PlannerDownloadModal({ platform, onClose }) {
  const pkg = platform ? (APP_PACKAGE_INFO[platform] || APP_PACKAGE_INFO.android) : null;
  const isAndroid = platform === 'android';
  const inAppBrowser = isAndroid ? detectInAppBrowser() : '';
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
    if (!platform || inAppBrowser || import.meta.env.PROD) return;
    startDownload(platform);
  }, [platform, inAppBrowser]);

  if (!platform || !pkg) return null;

  const chromeIntentUrl = typeof window !== 'undefined'
    ? `intent://${window.location.host}${window.location.pathname}#Intent;scheme=https;package=com.android.chrome;end`
    : 'https://tymvera-app.web.app';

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

        {inAppBrowser ? (
          <div className="download-steps">
            <strong>Open in Chrome to download</strong>
            <p className="fine-print">
              {inAppBrowser}&apos;s built-in browser blocks APK downloads and file saving. Open this page in Chrome first:
            </p>
            <ol>
              <li>Tap <strong>⋮</strong> (top right) and choose <strong>Open in Chrome</strong> (or Browser).</li>
              <li>Or tap <strong>Open in Chrome</strong> below, then download <strong>{pkg.filename}</strong>.</li>
            </ol>
            <div className="button-row">
              <a className="primary compact" href={chromeIntentUrl}>
                Open in Chrome
              </a>
              <a className="secondary" href={pkg.fallbackUrl} target="_blank" rel="noreferrer">
                Direct APK link
              </a>
            </div>
          </div>
        ) : import.meta.env.PROD ? (
          <div className="download-steps">
            <p>Install the update over your existing app and sign in with the same Google account to keep your progress.</p>
            <a className="primary compact" href={pkg.fallbackUrl} target="_blank" rel="noreferrer">
              Download from GitHub Releases
            </a>
          </div>
        ) : (
          <>
            <p className="download-modal-meta">
              {state.status === 'complete'
                ? state.fallback
                  ? 'Opened official release page.'
                  : `${pkg.filename} (${pkg.sizeFormatted}) saved to your device.`
                : state.status === 'error'
                  ? state.error
                  : state.status === 'verifying'
                    ? 'Preparing installer file…'
                    : `Downloading from tymvera-app.web.app · ${formatMB(state.receivedBytes)} MB / ${formatMB(state.totalBytes)} MB (${state.percent}%)`}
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
                      <li>If Play Protect says &ldquo;Unknown developer&rdquo; or &ldquo;Harmful&rdquo;, tap <strong>More details → Install anyway</strong>.</li>
                      <li>On <strong>Vivo / iQOO / Realme / Redmi</strong>: allow <strong>Install unknown apps</strong> for your browser and tap <strong>Install anyway / Local installation</strong> on the phone&apos;s security check.</li>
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
                Downloading directly from tymvera-app.web.app. Only the native Android and Windows apps can send task notifications.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
