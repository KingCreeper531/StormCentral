package io.github.kingcreeper531.stormcentral;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

/** Brings our server up to date ({@link PushRegistration#settle}), as often as it takes. */
public final class PushWorker extends Worker {

    public PushWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        return PushRegistration.settle(getApplicationContext()) ? Result.success() : Result.retry();
    }
}
