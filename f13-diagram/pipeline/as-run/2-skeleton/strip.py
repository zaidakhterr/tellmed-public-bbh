import cv2, numpy as np, sys
name = sys.argv[1]
ims = [cv2.imread(f'seamless-{name}-{i}.png') for i in range(1, 6)]
ims = [cv2.resize(im, (390, 844)) for im in ims]
gap = np.full((844, 8, 3), 255, np.uint8)
row = []
for im in ims:
    row += [im, gap]
cv2.imwrite(f'seamless-{name}.png', np.hstack(row[:-1]))
