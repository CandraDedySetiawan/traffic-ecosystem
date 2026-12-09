import numpy as np
import tensorflow as tf

keras_model = tf.keras.models.load_model("traffic_mobilenetv2.keras")

converter = tf.lite.TFLiteConverter.from_keras_model(keras_model)
tflite_model = converter.convert()

with open("traffic_mobilenetv2.tflite", "wb") as f:
    f.write(tflite_model)

# Uji kecocokan output Keras vs TFLite dengan gambar acak
dummy_input = np.random.uniform(0, 255, size=(1, 224, 224, 3)).astype(np.float32)
keras_out = keras_model.predict(dummy_input, verbose=0)

interpreter = tf.lite.Interpreter(model_path="traffic_mobilenetv2.tflite")
interpreter.allocate_tensors()
input_details = interpreter.get_input_details()
output_details = interpreter.get_output_details()

interpreter.set_tensor(input_details[0]["index"], dummy_input)
interpreter.invoke()
tflite_out = interpreter.get_tensor(output_details[0]["index"])

print("Ukuran file TFLite:", round(len(tflite_model) / (1024 * 1024), 2), "MB")
print("Selisih maksimum Keras vs TFLite:", float(np.max(np.abs(keras_out - tflite_out))))
