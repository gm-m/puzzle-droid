package com.puzzledroid.chess;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        registerPlugin(DocumentExportPlugin.class);
        registerPlugin(SharedPgnPlugin.class);
        super.onCreate(state);
    }
}
