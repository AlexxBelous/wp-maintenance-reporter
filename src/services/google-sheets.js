const { google } = require('googleapis');

class GoogleSheetsClient {
  constructor() {
    this.auth = null;
    this.sheets = null;
    this.sheetName = null;
    this.sheetId = null;
  }

  async authenticate(serviceAccountKey) {
    try {
      const auth = new google.auth.GoogleAuth({
        credentials: JSON.parse(serviceAccountKey),
        scopes: ['https://www.googleapis.com/auth/spreadsheets']
      });
      
      this.auth = await auth.getClient();
      this.sheets = google.sheets({ version: 'v4', auth: this.auth });
      
      console.log('✅ Успешная аутентификация в Google Sheets API');
      return true;
    } catch (error) {
      console.error('❌ Ошибка аутентификации Google Sheets:', error.message);
      throw error;
    }
  }

  /**
   * Находит самый свежий (активный) лист в таблице
   * Игнорирует служебные листы и выбирает первый видимый лист с датой в названии
   */
  async findActiveSheet(spreadsheetId) {
    try {
      console.log(`ℹ️ Получаю метаданные таблицы: ${spreadsheetId}`);
      
      const res = await this.sheets.spreadsheets.get({
        spreadsheetId,
        fields: 'sheets(properties(sheetId,title,hidden,gridProperties))'
      });

      if (!res.data.sheets || res.data.sheets.length === 0) {
        throw new Error('В таблице не найдено ни одного листа');
      }

      console.log(`ℹ️ Найдено листов в таблице: ${res.data.sheets.length}`);

      // Список служебных листов, которые нужно игнорировать
      const serviceSheets = [
        'Maintenance',
        'Special Instructions',
        'Migration',
        'Keywords',
        'Monthly Meeting'
      ];

      // Фильтруем листы:
      // 1. Видимые (не скрытые)
      // 2. НЕ служебные
      // 3. Содержат дату в названии (например, "Nov 05, 2026" или "Test - Nov 05, 2026")
      const datePattern = /\d{1,2}\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|January|February|March|April|May|June|July|August|September|October|November|December)\s*\d{1,2}?,?\s*\d{4}/i;

      const workingSheets = res.data.sheets.filter(sheet => {
        const isHidden = sheet.properties.hidden;
        const isService = serviceSheets.includes(sheet.properties.title);
        const hasDate = datePattern.test(sheet.properties.title);
        
        return !isHidden && !isService && hasDate;
      });

      console.log(`ℹ️ Рабочих листов с датой найдено: ${workingSheets.length}`);

      if (workingSheets.length === 0) {
        throw new Error(
          'Не найдено листов с датой в названии.\n' +
          'Служебные листы исключены: Maintenance, Special Instructions, Migration, Keywords, Monthly Meeting.\n' +
          'Проверьте, что в названии листа присутствует дата (например, "Nov 05, 2026").'
        );
      }

      // Берём первый лист с датой (самый левый = самый свежесозданный)
      const selectedSheet = workingSheets[0];
      this.sheetName = selectedSheet.properties.title;
      this.sheetId = selectedSheet.properties.sheetId;

      console.log(`✅ [Google Sheets] Выбран рабочий лист: "${this.sheetName}" (ID: ${this.sheetId})`);
      return this.sheetName;
    } catch (error) {
      console.error('❌ Ошибка поиска листа:', error.message);
      console.error('   Код ошибки:', error.code);
      console.error('   Проверьте:');
      console.error('   1. Что в названии рабочего листа есть дата (например, "Nov 05, 2026")');
      console.error('   2. Что лист не скрыт');
      console.error('   3. Что Service Account имеет доступ к таблице');
      throw error;
    }
  }

  /**
   * Нормализует URL для сравнения
   */
  _normalizeUrl(url) {
    if (!url) return '';
    return url
      .toLowerCase()
      .replace(/^https?:\/\//, '') // Удаляем http:// или https://
      .replace(/\/$/, '') // Удаляем завершающий слэш
      .trim();
  }

  /**
   * Находит колонку по URL сайта
   */
  async findColumnByUrl(spreadsheetId, url) {
    try {
      // Находим активный лист если еще не найден
      if (!this.sheetName) {
        await this.findActiveSheet(spreadsheetId);
      }

      const normalizedSearchUrl = this._normalizeUrl(url);
      console.log(`ℹ️ Ищу URL: "${normalizedSearchUrl}" в листе "${this.sheetName}"`);

      // Читаем 3-ю строку (где хранятся URL сайтов) - расширяем до AA для поддержки 26+ сайтов
      const range = `'${this.sheetName}'!A3:AA3`;
      console.log(`ℹ️ Читаю диапазон: ${range}`);
      
      const res = await this.sheets.spreadsheets.values.get({
        spreadsheetId,
        range
      });

      if (!res.data.values || res.data.values.length === 0) {
        throw new Error(`Третья строка листа "${this.sheetName}" пуста или не содержит данных`);
      }

      const headerRow = res.data.values[0];
      console.log(`ℹ️ Найдено ${headerRow.length} колонок в 3-й строке`);
      
      // Ищем колонку с совпадающим URL
      let foundColumnIndex = -1;
      for (let i = 0; i < headerRow.length; i++) {
        const cellUrl = this._normalizeUrl(headerRow[i]);
        console.log(`   Колонка ${this._numberToLetter(i + 1)}: "${headerRow[i]}" → нормализовано: "${cellUrl}"`);
        if (cellUrl === normalizedSearchUrl) {
          foundColumnIndex = i;
          break;
        }
      }

      if (foundColumnIndex === -1) {
        const availableUrls = headerRow
          .map((cell, idx) => `Колонка ${this._numberToLetter(idx + 1)}: ${cell || '(пусто)'}`)
          .join('\n  ');
        
        throw new Error(
          `URL "${url}" не найден в 3-й строке листа "${this.sheetName}".\n` +
          `Доступные URL:\n  ${availableUrls}`
        );
      }

      const columnNumber = foundColumnIndex + 1;
      const columnLetter = this._numberToLetter(columnNumber);
      
      console.log(`✅ [Google Sheets] URL найден в колонке ${columnLetter} (индекс ${columnNumber})`);
      return columnNumber;
    } catch (error) {
      console.error(`❌ Ошибка поиска колонки для ${url}:`, error.message);
      throw error;
    }
  }

  /**
   * Очищает колонку начиная с 4-й строки
   */
  async clearColumn(spreadsheetId, columnNumber, maxRows = 100) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      const range = `'${this.sheetName}'!${columnLetter}4:${columnLetter}${3 + maxRows}`;
      
      await this.sheets.spreadsheets.values.clear({
        spreadsheetId,
        range
      });

      console.log(`✅ [Google Sheets] Колонка ${columnLetter} очищена (строки 4-${3 + maxRows})`);
    } catch (error) {
      console.error('❌ Ошибка очистки колонки:', error.message);
      throw error;
    }
  }

  /**
   * Записывает результаты обновлений в таблицу
   */
  async writeResults(spreadsheetId, columnNumber, updates) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      
      if (!updates || updates.length === 0) {
        console.log(`ℹ️ [Google Sheets] Нет обновлений для записи в колонку ${columnLetter}`);
        return;
      }

      // Формируем значения для записи
      const values = updates.map(plugin => [
        `${plugin.name}: ${plugin.current_version} → ${plugin.new_version}`
      ]);

      // Вычисляем диапазон для записи
      const startRow = 4;
      const endRow = startRow + updates.length - 1;
      const range = `'${this.sheetName}'!${columnLetter}${startRow}:${columnLetter}${endRow}`;

      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: {
          values
        }
      });

      console.log(
        `✅ [Google Sheets] Записано ${updates.length} обновлений в колонку ${columnLetter}` +
        ` листа "${this.sheetName}" (строки ${startRow}-${endRow})`
      );
    } catch (error) {
      console.error('❌ Ошибка записи результатов:', error.message);
      throw error;
    }
  }

  /**
   * Записывает сообщение об ошибке
   */
  async writeErrorMessage(spreadsheetId, columnNumber, errorMessage) {
    try {
      const columnLetter = this._numberToLetter(columnNumber);
      const range = `'${this.sheetName}'!${columnLetter}4`;
      
      await this.sheets.spreadsheets.values.update({
        spreadsheetId,
        range,
        valueInputOption: 'RAW',
        requestBody: {
          values: [[`❌ Ошибка: ${errorMessage}`]]
        }
      });

      console.log(
        `⚠️ [Google Sheets] Записана ошибка в колонку ${columnLetter} ` +
        `листа "${this.sheetName}": ${errorMessage}`
      );
    } catch (error) {
      console.error('❌ Ошибка записи сообщения об ошибке:', error.message);
      throw error;
    }
  }

  /**
   * Преобразует номер колонки в буквенное обозначение (1 -> A, 27 -> AA)
   */
  _numberToLetter(num) {
    let letter = '';
    while (num > 0) {
      num--;
      letter = String.fromCharCode(65 + (num % 26)) + letter;
      num = Math.floor(num / 26);
    }
    return letter;
  }
}

module.exports = new GoogleSheetsClient();
