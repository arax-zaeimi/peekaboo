// The baby screen's picture and sound on this phone: the web baby screen's scenes, rest and sleep
// screens, noise, heartbeat and lullaby, run inside a WebView (see src/client/baby/stage.ts). The
// camera, microphone and calls stay native (baby-engine.ts); this only draws and plays, and does what
// the engine tells it. It lives while this screen is open: when the app is closed the baby screen keeps
// watching, and scenes and sounds wait until the app is opened again.
import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import type { PhoneBaby } from './baby-engine';
import { STAGE_HTML } from './baby-stage.html';

export function BabyStage({ engine }: { engine: PhoneBaby }) {
  const web = useRef<WebView<object>>(null);

  useEffect(() => {
    engine.attachStage((m) => web.current?.injectJavaScript(`window.__stage&&window.__stage(${JSON.stringify(m)});true;`));
    return () => engine.detachStage();
  }, [engine]);

  return (
    // The type's default extra props are `undefined`, which makes every prop `never`: name them `object`.
    <WebView<object>
      ref={web}
      style={styles.web}
      source={{ html: STAGE_HTML }}
      originWhitelist={['about:*']}
      javaScriptEnabled
      domStorageEnabled={false}
      allowFileAccess={false}
      cacheEnabled={false}
      // A baby screen starts its sounds without a tap, as a parent asks from afar.
      mediaPlaybackRequiresUserAction={false}
      allowsInlineMediaPlayback
      scrollEnabled={false}
      bounces={false}
      overScrollMode="never"
      setSupportMultipleWindows={false}
      onMessage={(e) => engine.onStageMessage(e.nativeEvent.data)}
      // The page can be taken away to free memory: start it again, and it asks the engine for its state.
      onRenderProcessGone={() => web.current?.reload()}
      onContentProcessDidTerminate={() => web.current?.reload()}
    />
  );
}

const styles = StyleSheet.create({ web: { ...StyleSheet.absoluteFill, backgroundColor: '#000' } });
