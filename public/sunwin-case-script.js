/* SUN.WIN fixed complaint script. No AI generation or free-form fallback. */
(() => {
  const fallback = "Dạ, hiện tại em chưa có bản ghi xác nhận nội dung này nên chưa thể thông báo chính xác. Em sẽ ghi nhận yêu cầu để bộ phận phụ trách đối chiếu ạ.";
  const steps = [
    ["Dạ, SUN.WIN xin chào anh/chị. Anh/chị đang gặp vấn đề gì cần hỗ trợ ạ? Em sẽ tiếp nhận và kiểm tra cụ thể giúp mình.", /cho em hỏi|xin chào|alo/i],
    ["Dạ, em đã hiểu nội dung anh/chị phản ánh. Để xác định nguyên nhân, em cần đối chiếu thông tin vé cược, kết quả mở thưởng và lịch sử thanh toán. Anh/chị cho em biết giao dịch phát sinh ngày nào ạ?", /đánh lô|trúng|chưa được trả|chưa nhận/i],
    ["Dạ, em đã ghi nhận ngày giao dịch. Anh/chị cho em xin ID game hoặc tên đăng nhập để xác định đúng tài khoản cần kiểm tra ạ?", /18[\/-]12[\/-]2026|18\/12/i],
    ["Dạ, em đã nhận được ID 353867322. Anh/chị xác nhận giúp em lượt cược này thuộc Lô miền Bắc đúng không ạ?", /353867322/],
    ["Dạ, anh/chị nhớ mình đã đặt những số nào trong lượt cược này không ạ?", /đúng|lô miền bắc/i],
    ["Dạ, em đã ghi nhận số 09. Anh/chị cho em hỏi mức cược của số này là bao nhiêu điểm ạ?", /09/],
    ["Dạ, em đã ghi nhận mức cược 50 điểm. Anh/chị còn lưu mã vé hoặc ảnh lịch sử đặt cược không ạ? Em cần đối chiếu đúng giao dịch trước khi xác định khoản thưởng.", /50\s*điểm/i],
    ["Dạ, em đã nhận được mã vé SW27AVAE. Anh/chị vui lòng chờ em đối chiếu thông tin vé và trạng thái thanh toán ạ.", /SW27AVAE/i],
    ["Dạ, em đang kiểm tra riêng ba nội dung: thông tin vé đã được ghi nhận, kết quả mở thưởng và trạng thái khoản thưởng trên hệ thống thanh toán.", /được|có mã|SW27AVAE/i],
    ["Dạ, em hiểu ạ. Em sẽ tập trung vào khoản thưởng anh/chị đang phản ánh. Sau khi đối chiếu, em cần xác định khoản tiền chưa được ghi nhận, đang chờ thanh toán hay đã có giao dịch thanh toán thành công.", /kiểm tra nhanh|trúng mà tiền|tiền không về/i],
    ["Dạ, em chưa muốn đưa ra nguyên nhân khi chưa xác định được trạng thái giao dịch. Em cần kiểm tra thêm thông tin kiểm soát liên quan để giải thích chính xác vì sao khoản thưởng chưa được chuyển vào số dư khả dụng ạ.", /sao lại|chờ thanh toán/i],
    ["Dạ, trong quá trình đối chiếu lịch sử tài khoản, ngoài vé Lô Đề anh/chị đang khiếu nại, em phát hiện thêm một phiên Tài Xỉu ngày 17/12/2026 có mã #3217493 cần được xác minh.", /được|kiểm tra|tiếp tục/i],
    ["Dạ, vì trong quá trình rà soát lịch sử giao dịch, hệ thống có ghi nhận một nội dung cần kiểm tra ở phiên này. Em cần xác minh rõ dữ liệu trước khi giải thích liệu nội dung đó có liên quan đến việc kiểm soát khoản thưởng Lô Đề hay không ạ.", /sao lại kiểm tra sang tài xỉu/i],
    ["Dạ, theo thông tin giao dịch đang được đối chiếu, phiên #3217493 ngày 17/12/2026 có hai khoản cược ở cả hai cửa: Cửa Tài 10.000.000 VNĐ; cửa Xỉu 10.000.000 VNĐ. Tổng số tiền đặt cược được phản ánh là 20.000.000 VNĐ. Em cần xác minh thời điểm đặt từng cửa, trạng thái xác nhận và lịch sử thao tác của phiên này.", /phiên đó|có vấn đề gì/i],
    ["Dạ, em ghi nhận ý kiến của anh/chị. Việc có giao dịch ở cả hai cửa chưa đủ để kết luận vi phạm. Bộ phận phụ trách cần đối chiếu quy định áp dụng tại thời điểm đặt cược và dữ liệu giao dịch thực tế để xác định có dấu hiệu vi phạm hay không ạ.", /chơi bình thường|có gì.*kiểm tra/i],
    ["Dạ, em xin phép xác nhận: phiên #3217493 có phải do chính anh/chị thực hiện không ạ?", /được|xác minh|tiếp tục/i],
    ["Dạ, anh/chị có nhớ mình đã đặt cả hai cửa Tài và Xỉu trong cùng phiên không ạ?", /đúng|anh chơi|chính anh/i],
    ["Dạ, anh/chị xác nhận giúp em: mỗi cửa là 10.000.000 VNĐ, tổng cộng 20.000.000 VNĐ, đúng không ạ?", /có|cả hai/i],
    ["Dạ, em đã ghi nhận lời xác nhận. Anh/chị có tự thực hiện cả hai giao dịch trên cùng thiết bị không, hay có sử dụng thiết bị khác trong phiên này ạ?", /đúng|20\.000\.000|10\.000\.000/i],
    ["Dạ, em đã ghi nhận. Anh/chị có cho người khác sử dụng tài khoản hoặc đăng nhập giúp trong khoảng thời gian diễn ra phiên cược không ạ?", /điện thoại|tự đặt|cùng thiết bị/i],
    ["Dạ, em đã ghi nhận đầy đủ. Các thông tin này sẽ được đối chiếu với lịch sử đăng nhập và dữ liệu thao tác thực tế của phiên.", /không có|không/i],
    ["Dạ, sau khi tiếp nhận thông tin, em cần làm rõ thêm một nội dung: hồ sơ giao dịch đang có cảnh báo cần rà soát liên quan đến nghi vấn vi phạm quy định cược. Em xin phép chuyển sang phần xác minh căn cứ của cảnh báo này.", /được|ghi nhận|tiếp tục/i],
    ["Dạ, em hiểu ý kiến của anh/chị. Em xin nói rõ, cảnh báo kiểm soát không đồng nghĩa với kết luận anh/chị gian lận. Để xác định chính xác, bộ phận chuyên môn phải kiểm tra dữ liệu phiên, nguồn ghi nhận, thời điểm phát sinh và quy định được áp dụng.", /gian lận|nghi vấn gì|không gian lận/i],
    ["Dạ, em không thể tự khẳng định việc đặt cả hai cửa là vi phạm. Nội dung cần xác minh là cách thức giao dịch được thực hiện, điều kiện áp dụng tại thời điểm đó và dữ liệu thực tế có đáp ứng dấu hiệu vi phạm theo quy định hay không.", /đặt cả|tài lẫn xỉu|có gì sai/i],
    ["Dạ, để trả lời chính xác, em cần căn cứ vào bản ghi cảnh báo thực tế. Bộ phận chuyên môn phải xác định loại tín hiệu, mã sự kiện, thời điểm ghi nhận, nguồn dữ liệu và kết quả đối chiếu. Em không muốn đưa ra một lỗi chung chung hoặc thông báo sai cho anh/chị.", /lỗi gì|phát hiện gì|cụ thể/i],
    ["Dạ, em ghi nhận yêu cầu của anh/chị. Nội dung cần được làm rõ gồm mã sự kiện thực tế, dữ liệu giao dịch liên quan, thời điểm phát sinh, quy định áp dụng và kết quả xác minh. Những thông tin được cung cấp phải dựa trên hồ sơ đã xác nhận, không phải suy đoán từ cảnh báo tự động.", /bằng chứng|đưa anh xem/i],
    ["Dạ, em hiểu đây là vấn đề anh/chị đặc biệt quan tâm. Việc cảnh báo và việc tạm giữ khoản tiền là hai nội dung phải có căn cứ riêng. Bên em cần xác định trạng thái khoản thưởng, thời điểm áp dụng biện pháp kiểm soát, đơn vị xử lý và căn cứ liên quan trước khi giải thích cho anh/chị.", /giữ tiền|không có bằng chứng|tạm giữ/i],
    ["Dạ, em ghi nhận ý kiến không đồng ý của anh/chị. Anh/chị có quyền yêu cầu làm rõ căn cứ và kết quả xác minh. Ở bước này, bên em chưa thể kết luận vi phạm nếu chưa có kết quả kiểm tra được xác nhận.", /không đồng ý|quy kết/i],
    ["Dạ, em xin làm rõ: vé Lô Đề ngày 18/12/2026 và phiên Tài Xỉu ngày 17/12/2026 là hai giao dịch khác nhau. Nếu bộ phận kiểm soát xác định có mối liên hệ giữa hai giao dịch, cần có dữ liệu và căn cứ cụ thể giải thích mối liên hệ đó. Không thể chỉ dựa vào việc tài khoản có giao dịch ở cả hai sản phẩm để kết luận vé Lô Đề vi phạm.", /tại sao.*tài xỉu|liên quan.*lô đề/i],
    ["Dạ, em cần xác nhận trạng thái khoản thưởng trên hệ thống thanh toán. Em sẽ phân biệt rõ khoản thưởng đã ghi nhận, khoản đang chờ xử lý và khoản đã được thanh toán. Chỉ khi có bản ghi xác nhận, bên em mới có thể thông báo chính xác tình trạng khoản tiền.", /tiền.*ở đâu|2[.,]?475[.,]?000/i],
    ["Dạ, nếu kết quả xác minh không có căn cứ áp dụng biện pháp hạn chế, bộ phận có thẩm quyền cần xử lý khoản thưởng theo quy định thanh toán và thông báo kết quả rõ ràng cho anh/chị.", /nếu.*không vi phạm|được trả/i],
    ["Dạ, em ghi nhận yêu cầu về thời hạn xử lý. Hồ sơ cần có phản hồi cụ thể về căn cứ cảnh báo của phiên #3217493, kết quả đối chiếu vé Lô Đề SW27AVAE và trạng thái khoản thưởng. Khi bộ phận phụ trách xác nhận thời hạn chính thức, bên em sẽ thông báo rõ cho anh/chị.", /bao giờ|khi nào.*kết quả/i],
    ["Dạ, em hiểu ạ. Kết quả phản hồi cần làm rõ những dữ liệu đã kiểm tra, căn cứ cảnh báo, trạng thái khoản tiền và hướng xử lý tiếp theo. Em sẽ ghi nhận yêu cầu nhận phản hồi đầy đủ, tránh chỉ trả lời chung chung là đang kiểm tra.", /không muốn.*chờ|không biết lý do/i],
    ["Dạ, em cảm ơn anh/chị đã phối hợp. Em đã ghi nhận hai nội dung cần xác minh: vé Lô Đề ngày 18/12/2026 và phiên Tài Xỉu #3217493 ngày 17/12/2026. Hai giao dịch sẽ được đối chiếu theo dữ liệu thực tế. Bên em cần thông báo rõ căn cứ, trạng thái khoản thưởng và kết quả xử lý khi có xác nhận chính thức ạ.", /được rồi|kiểm tra kỹ/i]
  ];
  let step = 0, closed = false, busy = false;
  window.SUNWIN_FIXED_CASE_RESET = () => { step = 0; closed = false; busy = false; };
  const normalize = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d").toLowerCase();
  const reply = message => {
    if (closed || busy) return;
    const m = normalize(message);
    if (/bằng chứng|chứng cứ|log|ip|ma su kien/.test(m)) return steps[25][0];
    if (/tien.*o dau|2.?475.?000/.test(m)) return steps[29][0];
    if (/tai xiu.*lien quan|sao lai.*tai xiu/.test(m)) return steps[28][0];
    if (/khong dong y|quy ket|gian lan/.test(m)) return steps[27][0];
    if (/khong co ban ghi|chua xac nhan/.test(m)) return fallback;
    const item = steps[step];
    if (!item) { closed = true; return null; }
    const answer = item[0];
    step++;
    if (step >= steps.length) closed = true;
    return answer;
  };
  window.SUNWIN_FIXED_CASE_REPLY = reply;
})();