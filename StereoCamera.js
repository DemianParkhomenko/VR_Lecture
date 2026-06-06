function StereoCamera(
    convergence,
    eyeSeparation,
    aspectRatio,
    fov,
    nearClippingDistance,
    farClippingDistance
) {
    this.setParameters = function(
        newConvergence,
        newEyeSeparation,
        newAspectRatio,
        newFov,
        newNearClippingDistance,
        newFarClippingDistance
    ) {
        this.mConvergence = Number(newConvergence);
        this.mEyeSeparation = Number(newEyeSeparation);
        this.mAspectRatio = Number(newAspectRatio);
        this.mFOV = Number(newFov) * Math.PI / 180.0;
        this.mNearClippingDistance = Number(newNearClippingDistance);
        this.mFarClippingDistance = Number(newFarClippingDistance);
    };

    this.calcLeftFrustum = function() {
        const top = this.mNearClippingDistance * Math.tan(this.mFOV / 2.0);
        const bottom = -top;
        const a = this.mAspectRatio * Math.tan(this.mFOV / 2.0) * this.mConvergence;
        const b = a - this.mEyeSeparation / 2.0;
        const c = a + this.mEyeSeparation / 2.0;
        const left = -b * this.mNearClippingDistance / this.mConvergence;
        const right = c * this.mNearClippingDistance / this.mConvergence;

        return m4.frustum(
            left,
            right,
            bottom,
            top,
            this.mNearClippingDistance,
            this.mFarClippingDistance
        );
    };

    this.calcRightFrustum = function() {
        const top = this.mNearClippingDistance * Math.tan(this.mFOV / 2.0);
        const bottom = -top;
        const a = this.mAspectRatio * Math.tan(this.mFOV / 2.0) * this.mConvergence;
        const b = a - this.mEyeSeparation / 2.0;
        const c = a + this.mEyeSeparation / 2.0;
        const left = -c * this.mNearClippingDistance / this.mConvergence;
        const right = b * this.mNearClippingDistance / this.mConvergence;

        return m4.frustum(
            left,
            right,
            bottom,
            top,
            this.mNearClippingDistance,
            this.mFarClippingDistance
        );
    };

    this.getLeftEyeTranslation = function() {
        return m4.translation(this.mEyeSeparation / 2.0, 0.0, 0.0);
    };

    this.getRightEyeTranslation = function() {
        return m4.translation(-this.mEyeSeparation / 2.0, 0.0, 0.0);
    };

    this.setParameters(
        convergence,
        eyeSeparation,
        aspectRatio,
        fov,
        nearClippingDistance,
        farClippingDistance
    );
}