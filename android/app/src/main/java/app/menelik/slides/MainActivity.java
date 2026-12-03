package app.menelik.slides;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(MenelikPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
