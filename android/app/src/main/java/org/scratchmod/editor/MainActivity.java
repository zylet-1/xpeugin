package org.scratchmod.editor;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.os.Build;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final int REQUEST_FILE = 101;
    private static final int REQUEST_SAVE_FILE = 102;
    private static final int REQUEST_MEDIA_PERMISSIONS = 103;
    private static final String APP_ASSET_URL = "https://appassets.androidplatform.net/assets/www/index.html";

    private WebView webView;
    private ValueCallback<Uri[]> fileChooserCallback;
    private PermissionRequest pendingWebPermission;
    private byte[] pendingSaveBytes;
    private String pendingSaveMimeType;
    private boolean openPackagerAfterSave;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applyImmersiveFullscreen();

        FrameLayout root = new FrameLayout(this);
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(root);

        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        // Scale the editor to the full landscape screen: index.html declares
        // width=device-width, and wide viewport + overview mode make the
        // WebView fit that layout to the display instead of a fixed width.
        webView.getSettings().setLoadWithOverviewMode(true);
        webView.getSettings().setUseWideViewPort(true);
        webView.getSettings().setSupportZoom(false);
        webView.getSettings().setBuiltInZoomControls(false);
        webView.getSettings().setDisplayZoomControls(false);
        webView.getSettings().setTextZoom(100);
        webView.getSettings().setMediaPlaybackRequiresUserGesture(false);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(true);
        webView.addJavascriptInterface(new ScratchBridge(), "ScratchAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return serveAsset(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if ("appassets.androidplatform.net".equals(uri.getHost())) {
                    return false;
                }
                if (request.isForMainFrame()) {
                    openExternal(uri);
                    return true;
                }
                return false;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileChooserCallback != null) {
                    fileChooserCallback.onReceiveValue(null);
                }
                fileChooserCallback = callback;
                try {
                    startActivityForResult(params.createIntent(), REQUEST_FILE);
                    return true;
                } catch (Exception error) {
                    fileChooserCallback = null;
                    callback.onReceiveValue(null);
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                runOnUiThread(() -> requestWebMediaPermission(request));
            }
        });
        webView.loadUrl(APP_ASSET_URL + "?androidApp=true");
    }

    /**
     * Serves the bundled editor (assets/www/...) for
     * https://appassets.androidplatform.net/assets/www/... URLs, the same
     * mapping androidx WebViewAssetLoader provided, without the dependency.
     * Returns null for anything else so the WebView handles it normally.
     */
    private WebResourceResponse serveAsset(Uri uri) {
        if (uri == null || !"appassets.androidplatform.net".equals(uri.getHost())) {
            return null;
        }
        String path = uri.getPath();
        if (path == null || !path.startsWith("/assets/")) {
            return null;
        }
        String assetPath = path.substring("/assets/".length());
        if (assetPath.isEmpty() || assetPath.contains("..") || assetPath.startsWith("/")) {
            return notFound();
        }
        try {
            InputStream input = getAssets().open(assetPath);
            String mimeType = mimeTypeFor(assetPath);
            String encoding = isTextMimeType(mimeType) ? "UTF-8" : null;
            return new WebResourceResponse(mimeType, encoding, input);
        } catch (IOException error) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse(
                "text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(),
                new ByteArrayInputStream("Not Found".getBytes(StandardCharsets.UTF_8)));
    }

    private static String mimeTypeFor(String assetPath) {
        String name = assetPath.toLowerCase(Locale.US);
        if (name.endsWith(".html") || name.endsWith(".htm")) return "text/html";
        if (name.endsWith(".js") || name.endsWith(".mjs")) return "text/javascript";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".json")) return "application/json";
        if (name.endsWith(".svg")) return "image/svg+xml";
        if (name.endsWith(".png")) return "image/png";
        if (name.endsWith(".jpg") || name.endsWith(".jpeg")) return "image/jpeg";
        if (name.endsWith(".gif")) return "image/gif";
        if (name.endsWith(".ico") || name.endsWith(".cur")) return "image/x-icon";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".mp3")) return "audio/mpeg";
        if (name.endsWith(".ogg")) return "audio/ogg";
        if (name.endsWith(".wav")) return "audio/wav";
        if (name.endsWith(".mp4")) return "video/mp4";
        if (name.endsWith(".webm")) return "video/webm";
        if (name.endsWith(".woff2")) return "font/woff2";
        if (name.endsWith(".woff")) return "font/woff";
        if (name.endsWith(".ttf")) return "font/ttf";
        if (name.endsWith(".otf")) return "font/otf";
        if (name.endsWith(".wasm")) return "application/wasm";
        if (name.endsWith(".txt") || name.endsWith(".hex")) return "text/plain";
        if (name.endsWith(".xml")) return "application/xml";
        return "application/octet-stream";
    }

    private static boolean isTextMimeType(String mimeType) {
        return mimeType.startsWith("text/")
                || "application/json".equals(mimeType)
                || "application/xml".equals(mimeType)
                || "image/svg+xml".equals(mimeType);
    }

    private void applyImmersiveFullscreen() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams attributes = getWindow().getAttributes();
            attributes.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(attributes);
        }
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) applyImmersiveFullscreen();
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
            // The editor remains available if the device has no browser handler.
        }
    }

    private void requestWebMediaPermission(PermissionRequest request) {
        List<String> permissions = new ArrayList<>();
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) {
                permissions.add(Manifest.permission.CAMERA);
            } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                permissions.add(Manifest.permission.RECORD_AUDIO);
            }
        }
        if (permissions.isEmpty()) {
            request.grant(request.getResources());
            return;
        }

        List<String> missingPermissions = new ArrayList<>();
        for (String permission : permissions) {
            if (checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED) {
                missingPermissions.add(permission);
            }
        }
        if (missingPermissions.isEmpty()) {
            request.grant(request.getResources());
            return;
        }
        pendingWebPermission = request;
        requestPermissions(missingPermissions.toArray(new String[0]), REQUEST_MEDIA_PERMISSIONS);
    }

    private void saveFile(String filename, String mimeType, String base64Data, boolean openPackagerAfterSave) {
        try {
            pendingSaveBytes = Base64.decode(base64Data, Base64.DEFAULT);
        } catch (IllegalArgumentException error) {
            pendingSaveBytes = null;
            return;
        }
        pendingSaveMimeType = mimeType == null || mimeType.isEmpty() ? "application/octet-stream" : mimeType;
        this.openPackagerAfterSave = openPackagerAfterSave;
        runOnUiThread(() -> {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType(pendingSaveMimeType);
            intent.putExtra(Intent.EXTRA_TITLE, safeFilename(filename));
            startActivityForResult(intent, REQUEST_SAVE_FILE);
        });
    }

    private String safeFilename(String filename) {
        if (filename == null || filename.trim().isEmpty()) {
            return "scratch-project.sb3";
        }
        return filename.replaceAll("[\\\\/:*?\"<>|]", "_");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQUEST_FILE) {
            if (fileChooserCallback != null) {
                Uri[] result = resultCode == RESULT_OK && data != null && data.getData() != null ?
                        new Uri[] {data.getData()} : null;
                fileChooserCallback.onReceiveValue(result);
                fileChooserCallback = null;
            }
            return;
        }
        if (requestCode == REQUEST_SAVE_FILE) {
            Uri destination = resultCode == RESULT_OK && data != null ? data.getData() : null;
            boolean saved = false;
            if (destination != null && pendingSaveBytes != null) {
                try (OutputStream output = getContentResolver().openOutputStream(destination)) {
                    if (output != null) {
                        output.write(pendingSaveBytes);
                        saved = true;
                    }
                } catch (Exception ignored) {
                    // Keep the editor open if saving was cancelled or storage failed.
                }
            }
            pendingSaveBytes = null;
            pendingSaveMimeType = null;
            if (saved && openPackagerAfterSave) {
                openExternal(Uri.parse("https://packager.turbowarp.org/"));
            }
            openPackagerAfterSave = false;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_MEDIA_PERMISSIONS && pendingWebPermission != null) {
            boolean granted = grantResults.length > 0;
            for (int result : grantResults) {
                granted &= result == PackageManager.PERMISSION_GRANTED;
            }
            if (granted) {
                pendingWebPermission.grant(pendingWebPermission.getResources());
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class ScratchBridge {
        @JavascriptInterface
        public void openExternal(String url) {
            // Built-in Scratch link in the editor menu bar: hand https
            // links (scratch.mit.edu) to the system browser so the
            // editor and the current project stay open in the app.
            if (url == null) {
                return;
            }
            Uri uri = Uri.parse(url);
            if ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme())) {
                runOnUiThread(() -> MainActivity.this.openExternal(uri));
            }
        }

        @JavascriptInterface
        public void saveFile(String filename, String mimeType, String base64Data) {
            MainActivity.this.saveFile(filename, mimeType, base64Data, false);
        }

        @JavascriptInterface
        public void saveFileAndOpenPackager(String filename, String mimeType, String base64Data) {
            MainActivity.this.saveFile(filename, mimeType, base64Data, true);
        }
    }
}
