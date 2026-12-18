# models/

Put the two files from `skinova-model.zip` here (produced by `training/train_acne_detector.ipynb`):

- `acne-detector.onnx`: the YOLOv8-nano lesion detector
- `model_meta.json`: its model card: classes, input size, thresholds, measured accuracy, dataset and licence

Then commit and push. The app finds them automatically. Without them, spots are counted by tapping.
Open in Colab: https://colab.research.google.com/github/Mustafa105/skinova/blob/main/training/train_acne_detector.ipynb
