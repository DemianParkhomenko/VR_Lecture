'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let webcamPlane;                // Plane that displays the live camera feed
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.
let stereoCam;                  // Object holding stereo camera and its parameters
let webcamVideo;                // Hidden video element for the webcam stream
let webcamTexture;               // Texture updated from the webcam stream

const sceneState = {
    eyeSeparation: 1.4,
    convergence: 14.0,
    aspectRatio: 1.0,
    fov: 45.0,
    nearClip: 8.0,
    farClip: 30.0
};


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    // Location of the attribute variable in the shader program.
    this.iAttribVertex = -1;
    this.iAttribTexCoord = -1;
    // Location of the uniform specifying a color for the primitive.
    this.iColor = -1;
    // Location of the uniform matrix representing the combined transformation.
    this.iModelViewProjectionMatrix = -1;
    this.iUseTexture = -1;
    this.iSampler = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


function getControlValue(id, fallback) {
    const element = document.getElementById(id);
    if (!element) {
        return fallback;
    }
    const value = Number(element.value);
    return Number.isFinite(value) ? value : fallback;
}


function updateControlLabels() {
    const values = [
        ['eyeSeparation', 'eyeSeparationValue'],
        ['fov', 'fovValue'],
        ['nearClip', 'nearClipValue'],
        ['convergence', 'convergenceValue'],
        ['farClip', 'farClipValue']
    ];

    values.forEach(([inputId, valueId]) => {
        const input = document.getElementById(inputId);
        const output = document.getElementById(valueId);
        if (input && output) {
            output.textContent = input.value;
        }
    });
}


function syncSceneStateFromControls() {
    sceneState.eyeSeparation = getControlValue('eyeSeparation', sceneState.eyeSeparation);
    sceneState.convergence = getControlValue('convergence', sceneState.convergence);
    sceneState.fov = getControlValue('fov', sceneState.fov);
    sceneState.nearClip = getControlValue('nearClip', sceneState.nearClip);
    sceneState.farClip = Math.max(sceneState.nearClip + 1.0, getControlValue('farClip', sceneState.farClip));
    sceneState.aspectRatio = gl.canvas.width / gl.canvas.height;

    stereoCam.setParameters(
        sceneState.convergence,
        sceneState.eyeSeparation,
        sceneState.aspectRatio,
        sceneState.fov,
        sceneState.nearClip,
        sceneState.farClip
    );
}


function resizeCanvasToDisplaySize(canvas) {
    const displayWidth = Math.floor(canvas.clientWidth * window.devicePixelRatio);
    const displayHeight = Math.floor(canvas.clientHeight * window.devicePixelRatio);

    if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
        canvas.width = displayWidth;
        canvas.height = displayHeight;
    }
}


function ensureWebcamTexture() {
    if (!webcamTexture) {
        webcamTexture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, webcamTexture);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.texImage2D(
            gl.TEXTURE_2D,
            0,
            gl.RGBA,
            1,
            1,
            0,
            gl.RGBA,
            gl.UNSIGNED_BYTE,
            new Uint8Array([0, 0, 0, 255])
        );
    }
}


function updateWebcamTexture() {
    if (!webcamVideo || webcamVideo.readyState < webcamVideo.HAVE_CURRENT_DATA) {
        return;
    }

    ensureWebcamTexture();
    gl.bindTexture(gl.TEXTURE_2D, webcamTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, webcamVideo);
}


function drawWebcamPlane(projectionMatrix, eyeMatrix) {
    if (!webcamTexture) {
        return;
    }

    const halfHeight = stereoCam.mConvergence * Math.tan(stereoCam.mFOV / 2.0);
    const halfWidth = halfHeight * stereoCam.mAspectRatio;
    const planeScale = m4.scaling(halfWidth, halfHeight, 1.0);
    const planeTranslate = m4.translation(0, 0, -stereoCam.mConvergence);
    const planeModel = m4.multiply(planeTranslate, planeScale);
    const modelView = m4.multiply(eyeMatrix, planeModel);

    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, projectionMatrix);
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, modelView);
    gl.uniform1i(shProgram.iUseTexture, 1);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, webcamTexture);
    gl.uniform1i(shProgram.iSampler, 0);
    webcamPlane.Draw();
}


function drawStereoModel(projectionMatrix, eyeMatrix, sceneMatrix) {
    const modelTranslate = m4.translation(0, -0.5, -10.0);
    const rotatedModel = m4.multiply(sceneMatrix, modelTranslate);
    const modelView = m4.multiply(eyeMatrix, rotatedModel);

    gl.uniformMatrix4fv(shProgram.iProjectionMatrix, false, projectionMatrix);
    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, modelView);
    gl.uniform1i(shProgram.iUseTexture, 0);

    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1, 1);
    gl.uniform4fv(shProgram.iColor, [0.87, 0.87, 0.87, 1.0]);
    surface.DrawFilled();
    gl.disable(gl.POLYGON_OFFSET_FILL);

    gl.disable(gl.DEPTH_TEST);
    gl.uniform4fv(shProgram.iColor, [1.0, 1.0, 1.0, 1.0]);
    surface.DrawWireframe();
    gl.enable(gl.DEPTH_TEST);
}


function drawEye(isLeft, sceneMatrix) {
    const projectionMatrix = isLeft ? stereoCam.calcLeftFrustum() : stereoCam.calcRightFrustum();
    const eyeMatrix = isLeft ? stereoCam.getLeftEyeTranslation() : stereoCam.getRightEyeTranslation();

    drawWebcamPlane(projectionMatrix, eyeMatrix);
    drawStereoModel(projectionMatrix, eyeMatrix, sceneMatrix);
}


function draw() {
    resizeCanvasToDisplaySize(gl.canvas);
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    syncSceneStateFromControls();
    updateWebcamTexture();
    const sceneMatrix = spaceball.getViewMatrix();

    gl.clearColor(0.03, 0.03, 0.05, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.colorMask(true, false, false, true);
    drawEye(true, sceneMatrix);

    gl.clear(gl.DEPTH_BUFFER_BIT);

    gl.colorMask(false, true, true, true);
    drawEye(false, sceneMatrix);

    gl.colorMask(true, true, true, true);
}


function animate() {
    draw();
    requestAnimationFrame(animate);
}


function setupControls() {
    const controlIds = ['eyeSeparation', 'convergence', 'fov', 'nearClip', 'farClip'];
    controlIds.forEach((id) => {
        const element = document.getElementById(id);
        if (element) {
            element.addEventListener('input', updateControlLabels);
        }
    });

    updateControlLabels();
}


async function setupWebcam() {
    webcamVideo = document.getElementById('webcam');
    if (!webcamVideo || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const message = document.getElementById('camera-status');
        if (message) {
            message.textContent = 'Webcam unavailable in this browser or context.';
        }
        return;
    }

    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        webcamVideo.srcObject = stream;
        await webcamVideo.play();
        ensureWebcamTexture();
        const message = document.getElementById('camera-status');
        if (message) {
            message.textContent = 'Webcam stream active.';
        }
    } catch (error) {
        const message = document.getElementById('camera-status');
        if (message) {
            message.textContent = 'Camera access was denied or unavailable.';
        }
    }
}

/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Basic', prog);
    shProgram.Use();

    shProgram.iAttribVertex              = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribTexCoord            = gl.getAttribLocation(prog, "texcoord");
    shProgram.iModelViewMatrix           = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iProjectionMatrix          = gl.getUniformLocation(prog, "ProjectionMatrix");
    shProgram.iColor                     = gl.getUniformLocation(prog, "color");
    shProgram.iUseTexture                = gl.getUniformLocation(prog, "useTexture");
    shProgram.iSampler                   = gl.getUniformLocation(prog, "sampler");

    let data = {};
    
    CreateSurfaceData(data)

    surface = new Model('Surface');
    surface.BufferData(data.verticesF32, data.indicesU16);

    let webcamData = {};
    CreateWebcamPlaneData(webcamData);
    webcamPlane = new TexturedQuad('WebcamPlane');
    webcamPlane.BufferData(webcamData.verticesF32, webcamData.texcoordsF32, webcamData.indicesU16);

    stereoCam = new StereoCamera(
        sceneState.convergence,
        sceneState.eyeSeparation,
        1.0,
        sceneState.fov,
        sceneState.nearClip,
        sceneState.farClip
    );

    gl.enable(gl.DEPTH_TEST);
    gl.uniform1i(shProgram.iUseTexture, 0);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    setupControls();
    spaceball = new TrackballRotator(canvas, null, 0);

    setupWebcam();
    animate();
}
